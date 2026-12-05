import "server-only";

import { crc32, inflateRawSync } from "node:zlib";
import { AttachmentInvalidFileError } from "./attachment-validation.errors";

export const ZIP_INSPECTION_LIMITS = {
  maxUncompressedSize: 10 * 1024 * 1024,
} as const;

export type ZipArchiveInspector = {
  inspect(
    data: Uint8Array,
    fileName: string,
    requiredEntries?: readonly string[],
  ): void;
};

type CentralDirectoryEntry = {
  name: Uint8Array;
  flags: number;
  compression: number;
  crc: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
  dataOffset: number;
};

type ArchiveMetadata = {
  entries: Map<string, CentralDirectoryEntry[]>;
};

function bytesToKey(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

function hasSameBytes(first: Uint8Array, second: Uint8Array): boolean {
  return (
    first.byteLength === second.byteLength &&
    first.every((byte, index) => byte === second[index])
  );
}

function parseCentralDirectory(
  view: DataView,
  offset: number,
  size: number,
  expectedEntries: number,
  endOffset: number,
): ArchiveMetadata | null {
  const directoryEnd = offset + size;

  if (
    !Number.isSafeInteger(directoryEnd) ||
    offset < 0 ||
    size < 0 ||
    directoryEnd !== endOffset ||
    directoryEnd > view.byteLength
  ) {
    return null;
  }

  const entries = new Map<string, CentralDirectoryEntry[]>();

  const localRanges: Array<{ start: number; end: number }> = [];

  let cursor = offset;
  let entryCount = 0;

  while (cursor < directoryEnd) {
    const fixedHeaderSize = 46;

    if (
      cursor + fixedHeaderSize > directoryEnd ||
      view.getUint32(cursor, true) !== 0x02014b50
    ) {
      return null;
    }

    const flags = view.getUint16(cursor + 8, true);
    const compression = view.getUint16(cursor + 10, true);
    const allowedFlags =
      0x0008 | // Data descriptor
      0x0800 | // UTF-8 filenames
      (compression === 8 ? 0x0006 : 0); // Deflate compression options

    if ((flags & ~allowedFlags) !== 0) {
      return null;
    }
    const crc = view.getUint32(cursor + 16, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const fileNameLength = view.getUint16(cursor + 28, true);
    const extraFieldLength = view.getUint16(cursor + 30, true);
    const fileCommentLength = view.getUint16(cursor + 32, true);
    const diskNumberStart = view.getUint16(cursor + 34, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const recordSize =
      fixedHeaderSize + fileNameLength + extraFieldLength + fileCommentLength;

    if (
      cursor + recordSize > directoryEnd ||
      diskNumberStart !== 0 ||
      compressedSize === 0xffffffff ||
      uncompressedSize === 0xffffffff ||
      localHeaderOffset === 0xffffffff
    ) {
      return null;
    }

    const nameStart = cursor + fixedHeaderSize;

    const name = new Uint8Array(
      view.buffer,
      view.byteOffset + nameStart,
      fileNameLength,
    );

    const localHeaderSize = 30;

    if (
      localHeaderOffset + localHeaderSize > offset ||
      localHeaderOffset + localHeaderSize > view.byteLength ||
      view.getUint32(localHeaderOffset, true) !== 0x04034b50
    ) {
      return null;
    }

    const localFlags = view.getUint16(localHeaderOffset + 6, true);
    const localCompression = view.getUint16(localHeaderOffset + 8, true);
    const localCrc = view.getUint32(localHeaderOffset + 14, true);
    const localCompressedSize = view.getUint32(localHeaderOffset + 18, true);
    const localUncompressedSize = view.getUint32(localHeaderOffset + 22, true);
    const localNameLength = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLength = view.getUint16(localHeaderOffset + 28, true);

    const localNameStart = localHeaderOffset + localHeaderSize;
    const localExtraStart = localNameStart + localNameLength;
    const localDataStart = localExtraStart + localExtraLength;
    const compressedDataEnd = localDataStart + compressedSize;

    if (
      localNameStart + localNameLength > offset ||
      localExtraStart + localExtraLength > offset ||
      localDataStart > offset ||
      compressedDataEnd > offset ||
      compressedDataEnd > view.byteLength ||
      localFlags !== flags ||
      localCompression !== compression
    ) {
      return null;
    }

    const localName = new Uint8Array(
      view.buffer,
      view.byteOffset + localNameStart,
      localNameLength,
    );

    if (!hasSameBytes(name, localName)) {
      return null;
    }

    // General purpose bit 3 means CRC and sizes are supplied
    // after the compressed data in a data descriptor.
    const hasDataDescriptor = (flags & 0x0008) !== 0;

    let localRangeEnd = compressedDataEnd;

    if (hasDataDescriptor) {
      if (
        (localCrc !== 0 && localCrc !== crc) ||
        (localCompressedSize !== 0 && localCompressedSize !== compressedSize) ||
        (localUncompressedSize !== 0 &&
          localUncompressedSize !== uncompressedSize)
      ) {
        return null;
      }

      // A data descriptor contains:
      // CRC32 (4 bytes), compressed size (4 bytes),
      // uncompressed size (4 bytes).
      // Its optional signature is 0x08074b50.
      const descriptorOffset = compressedDataEnd;

      function hasValidDescriptor(
        valuesOffset: number,
        descriptorSize: number,
      ): boolean {
        if (valuesOffset + 12 > offset) {
          return false;
        }

        return (
          view.getUint32(valuesOffset, true) === crc &&
          view.getUint32(valuesOffset + 4, true) === compressedSize &&
          view.getUint32(valuesOffset + 8, true) === uncompressedSize &&
          descriptorOffset + descriptorSize <= offset
        );
      }

      const hasSignature =
        descriptorOffset + 16 <= offset &&
        view.getUint32(descriptorOffset, true) === 0x08074b50;

      const hasValidSignedDescriptor =
        hasSignature && hasValidDescriptor(descriptorOffset + 4, 16);

      const hasValidUnsignedDescriptor = hasValidDescriptor(
        descriptorOffset,
        12,
      );

      if (!hasValidSignedDescriptor && !hasValidUnsignedDescriptor) {
        return null;
      }

      localRangeEnd = hasValidSignedDescriptor
        ? descriptorOffset + 16
        : descriptorOffset + 12;
    } else if (
      localCrc !== crc ||
      localCompressedSize !== compressedSize ||
      localUncompressedSize !== uncompressedSize
    ) {
      return null;
    }

    localRanges.push({
      start: localHeaderOffset,
      end: localRangeEnd,
    });

    const entry: CentralDirectoryEntry = {
      name: new Uint8Array(name),
      flags,
      compression,
      crc,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
      dataOffset: localDataStart,
    };

    const key = bytesToKey(name);
    const existing = entries.get(key) ?? [];

    existing.push(entry);
    entries.set(key, existing);

    cursor += recordSize;
    entryCount++;
  }

  if (cursor !== directoryEnd || entryCount !== expectedEntries) {
    return null;
  }

  // Reject overlapping local entries, including their data descriptors.
  localRanges.sort((first, second) => first.start - second.start);

  for (let index = 1; index < localRanges.length; index++) {
    const previous = localRanges[index - 1];
    const current = localRanges[index];

    if (!previous || !current || current.start < previous.end) {
      return null;
    }
  }

  return { entries };
}

function parseEndOfCentralDirectory(data: Uint8Array): ArchiveMetadata | null {
  const minimumRecordSize = 22;
  const maxCommentSize = 65_535;

  if (data.byteLength < minimumRecordSize) {
    return null;
  }

  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);

  const minimumOffset = Math.max(
    0,
    data.byteLength - minimumRecordSize - maxCommentSize,
  );

  let eocdOffset = -1;

  // EOCD signature: 0x06054b50
  for (
    let offset = data.byteLength - minimumRecordSize;
    offset >= minimumOffset;
    offset--
  ) {
    if (view.getUint32(offset, true) !== 0x06054b50) {
      continue;
    }

    const commentLength = view.getUint16(offset + 20, true);

    if (offset + minimumRecordSize + commentLength === data.byteLength) {
      eocdOffset = offset;
      break;
    }
  }

  if (eocdOffset === -1) {
    return null;
  }

  const diskNumber = view.getUint16(eocdOffset + 4, true);
  const centralDirectoryDisk = view.getUint16(eocdOffset + 6, true);
  const entriesOnDisk = view.getUint16(eocdOffset + 8, true);
  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const centralDirectorySize = view.getUint32(eocdOffset + 12, true);
  const centralDirectoryOffset = view.getUint32(eocdOffset + 16, true);

  if (diskNumber !== 0 || centralDirectoryDisk !== 0) {
    return null;
  }

  const requiresZip64 =
    entriesOnDisk === 0xffff ||
    totalEntries === 0xffff ||
    centralDirectorySize === 0xffffffff ||
    centralDirectoryOffset === 0xffffffff;

  if (!requiresZip64) {
    if (entriesOnDisk !== totalEntries) {
      return null;
    }

    return parseCentralDirectory(
      view,
      centralDirectoryOffset,
      centralDirectorySize,
      totalEntries,
      eocdOffset,
    );
  }

  // ZIP64 locator must immediately precede EOCD.
  const locatorOffset = eocdOffset - 20;

  if (locatorOffset < 0 || view.getUint32(locatorOffset, true) !== 0x07064b50) {
    return null;
  }

  const zip64Disk = view.getUint32(locatorOffset + 4, true);
  const zip64OffsetBig = view.getBigUint64(locatorOffset + 8, true);
  const totalDisks = view.getUint32(locatorOffset + 16, true);

  if (
    zip64Disk !== 0 ||
    totalDisks !== 1 ||
    zip64OffsetBig > BigInt(Number.MAX_SAFE_INTEGER)
  ) {
    return null;
  }

  const zip64Offset = Number(zip64OffsetBig);

  if (
    zip64Offset < 0 ||
    zip64Offset + 56 > locatorOffset ||
    view.getUint32(zip64Offset, true) !== 0x06064b50
  ) {
    return null;
  }

  const zip64RecordSize = view.getBigUint64(zip64Offset + 4, true);

  if (
    zip64RecordSize < BigInt(44) ||
    BigInt(zip64Offset) + BigInt(12) + zip64RecordSize !== BigInt(locatorOffset)
  ) {
    return null;
  }

  const zip64DiskNumber = view.getUint32(zip64Offset + 16, true);
  const zip64CentralDirectoryDisk = view.getUint32(zip64Offset + 20, true);
  const zip64EntriesOnDisk = view.getBigUint64(zip64Offset + 24, true);
  const zip64TotalEntries = view.getBigUint64(zip64Offset + 32, true);
  const zip64CentralDirectorySize = view.getBigUint64(zip64Offset + 40, true);
  const zip64CentralDirectoryOffset = view.getBigUint64(zip64Offset + 48, true);

  const safeIntegerLimit = BigInt(Number.MAX_SAFE_INTEGER);

  if (
    zip64DiskNumber !== 0 ||
    zip64CentralDirectoryDisk !== 0 ||
    zip64EntriesOnDisk !== zip64TotalEntries ||
    zip64EntriesOnDisk > safeIntegerLimit ||
    zip64CentralDirectorySize > safeIntegerLimit ||
    zip64CentralDirectoryOffset > safeIntegerLimit ||
    (entriesOnDisk !== 0xffff &&
      BigInt(entriesOnDisk) !== zip64EntriesOnDisk) ||
    (totalEntries !== 0xffff && BigInt(totalEntries) !== zip64TotalEntries) ||
    (centralDirectorySize !== 0xffffffff &&
      BigInt(centralDirectorySize) !== zip64CentralDirectorySize) ||
    (centralDirectoryOffset !== 0xffffffff &&
      BigInt(centralDirectoryOffset) !== zip64CentralDirectoryOffset)
  ) {
    return null;
  }

  return parseCentralDirectory(
    view,
    Number(zip64CentralDirectoryOffset),
    Number(zip64CentralDirectorySize),
    Number(zip64TotalEntries),
    zip64Offset,
  );
}

export function createZipArchiveInspector(): ZipArchiveInspector {
  function inspect(
    data: Uint8Array,
    fileName: string,
    requiredEntries: readonly string[] = [],
  ): void {
    const archive = parseEndOfCentralDirectory(data);

    if (!archive) {
      throw new AttachmentInvalidFileError(fileName);
    }

    const required = new Map<string, CentralDirectoryEntry>();

    for (const entryName of new Set(requiredEntries)) {
      const key = bytesToKey(new TextEncoder().encode(entryName));
      const matchingEntries = archive.entries.get(key);

      const matchingEntry = matchingEntries?.[0];

      if (!matchingEntry || matchingEntries.length !== 1) {
        throw new AttachmentInvalidFileError(fileName);
      }

      required.set(entryName, matchingEntry);
    }

    if (required.size === 0) {
      return;
    }

    let totalUncompressedSize = 0;
    let declaredUncompressedSize = 0;

    for (const entry of required.values()) {
      if (entry.compression !== 0 && entry.compression !== 8) {
        throw new AttachmentInvalidFileError(fileName);
      }

      if ((entry.flags & 0x0001) !== 0 || (entry.flags & 0x0040) !== 0) {
        throw new AttachmentInvalidFileError(fileName);
      }

      if (
        entry.uncompressedSize > ZIP_INSPECTION_LIMITS.maxUncompressedSize ||
        declaredUncompressedSize + entry.uncompressedSize >
          ZIP_INSPECTION_LIMITS.maxUncompressedSize
      ) {
        throw new AttachmentInvalidFileError(fileName);
      }

      declaredUncompressedSize += entry.uncompressedSize;
    }

    for (const entry of required.values()) {
      const compressedData = data.subarray(
        entry.dataOffset,
        entry.dataOffset + entry.compressedSize,
      );

      let uncompressedData: Uint8Array;

      try {
        if (entry.compression === 0) {
          uncompressedData = compressedData;
        } else {
          uncompressedData = inflateRawSync(compressedData, {
            maxOutputLength: Math.max(1, entry.uncompressedSize),
            rejectGarbageAfterEnd: true,
          });
        }
      } catch {
        throw new AttachmentInvalidFileError(fileName);
      }

      totalUncompressedSize += uncompressedData.byteLength;

      if (
        uncompressedData.byteLength !== entry.uncompressedSize ||
        totalUncompressedSize > ZIP_INSPECTION_LIMITS.maxUncompressedSize ||
        crc32(uncompressedData) >>> 0 !== entry.crc
      ) {
        throw new AttachmentInvalidFileError(fileName);
      }
    }
  }

  return { inspect };
}
