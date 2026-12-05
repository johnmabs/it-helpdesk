import { describe, expect, it, vi } from "vitest";
import { strToU8, zipSync } from "fflate";

import {
  createZipArchiveInspector,
  ZIP_INSPECTION_LIMITS,
} from "./zip-archive-inspector.service";
import { AttachmentInvalidFileError } from "./attachment-validation.errors";

vi.mock("server-only", () => ({}));

const inspector = createZipArchiveInspector();

function createArchive(entries: Record<string, Uint8Array>): Uint8Array {
  return zipSync(entries);
}

function createArchiveWithDuplicateEntry(
  name: string,
  firstContent: Uint8Array,
  secondContent: Uint8Array,
): Uint8Array {
  const archive = createArchive({
    [name]: firstContent,
  });

  const centralDirectoryOffset = getCentralDirectoryOffset(archive);
  const eocdOffset = findEndOfCentralDirectoryOffset(archive);

  const localRecord = archive.slice(0, centralDirectoryOffset);
  const centralEntry = archive.slice(centralDirectoryOffset, eocdOffset);

  const secondLocalRecord = createArchive({
    [name]: secondContent,
  });

  const secondCentralOffset = getCentralDirectoryOffset(secondLocalRecord);
  const secondLocalRecordData = secondLocalRecord.slice(0, secondCentralOffset);

  const duplicatedCentralEntry = new Uint8Array(centralEntry);
  const duplicatedCentralView = new DataView(duplicatedCentralEntry.buffer);

  duplicatedCentralView.setUint32(42, localRecord.length, true);

  const localRecords = new Uint8Array(
    localRecord.length + secondLocalRecordData.length,
  );

  localRecords.set(localRecord);
  localRecords.set(secondLocalRecordData, localRecord.length);

  const centralDirectory = new Uint8Array(
    centralEntry.length + duplicatedCentralEntry.length,
  );

  centralDirectory.set(centralEntry);
  centralDirectory.set(duplicatedCentralEntry, centralEntry.length);

  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);

  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(8, 2, true);
  eocdView.setUint16(10, 2, true);
  eocdView.setUint32(12, centralDirectory.length, true);
  eocdView.setUint32(16, localRecords.length, true);

  const result = new Uint8Array(
    localRecords.length + centralDirectory.length + eocd.length,
  );

  result.set(localRecords);
  result.set(centralDirectory, localRecords.length);
  result.set(eocd, localRecords.length + centralDirectory.length);

  return result;
}

function createDocxArchive(): Uint8Array {
  return createArchive({
    "[Content_Types].xml": strToU8('<?xml version="1.0"?><Types></Types>'),
    "word/document.xml": strToU8('<?xml version="1.0"?><document></document>'),
  });
}

function findEndOfCentralDirectoryOffset(data: Uint8Array): number {
  for (let offset = data.length - 22; offset >= 0; offset--) {
    if (
      data[offset] === 0x50 &&
      data[offset + 1] === 0x4b &&
      data[offset + 2] === 0x05 &&
      data[offset + 3] === 0x06
    ) {
      return offset;
    }
  }

  throw new Error("End of central directory not found");
}

function getCentralDirectoryOffset(data: Uint8Array): number {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const eocdOffset = findEndOfCentralDirectoryOffset(data);

  return view.getUint32(eocdOffset + 16, true);
}

function getLocalHeaderOffset(data: Uint8Array): number {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const centralDirectoryOffset = getCentralDirectoryOffset(data);

  return view.getUint32(centralDirectoryOffset + 42, true);
}

function createCorruptedArchive(): Uint8Array {
  return new Uint8Array(
    createArchive({
      "[Content_Types].xml": strToU8("<Types></Types>"),
    }),
  );
}

function createArchiveWithDataDescriptor(withSignature = true): Uint8Array {
  const archive = createCorruptedArchive();
  const view = new DataView(archive.buffer);

  const centralDirectoryOffset = getCentralDirectoryOffset(archive);
  const localHeaderOffset = getLocalHeaderOffset(archive);

  const compressedSize = view.getUint32(centralDirectoryOffset + 20, true);
  const uncompressedSize = view.getUint32(centralDirectoryOffset + 24, true);
  const crc = view.getUint32(centralDirectoryOffset + 16, true);

  const descriptor = new Uint8Array(withSignature ? 16 : 12);
  const descriptorView = new DataView(descriptor.buffer);
  const descriptorOffset = withSignature ? 4 : 0;

  if (withSignature) {
    descriptorView.setUint32(0, 0x08074b50, true);
  }

  descriptorView.setUint32(descriptorOffset, crc, true);
  descriptorView.setUint32(descriptorOffset + 4, compressedSize, true);
  descriptorView.setUint32(descriptorOffset + 8, uncompressedSize, true);

  const result = new Uint8Array(archive.length + descriptor.length);

  result.set(archive.subarray(0, centralDirectoryOffset));
  result.set(descriptor, centralDirectoryOffset);
  result.set(
    archive.subarray(centralDirectoryOffset),
    centralDirectoryOffset + descriptor.length,
  );

  const resultView = new DataView(result.buffer);
  const updatedCentralDirectoryOffset =
    centralDirectoryOffset + descriptor.length;

  resultView.setUint16(localHeaderOffset + 6, 0x0008, true);
  resultView.setUint16(updatedCentralDirectoryOffset + 8, 0x0008, true);

  resultView.setUint32(localHeaderOffset + 14, 0, true);
  resultView.setUint32(localHeaderOffset + 18, 0, true);
  resultView.setUint32(localHeaderOffset + 22, 0, true);

  const eocdOffset = findEndOfCentralDirectoryOffset(result);

  resultView.setUint32(eocdOffset + 16, updatedCentralDirectoryOffset, true);

  return result;
}

function createArchiveWithTrailingCompressedData(): Uint8Array {
  const archive = createCorruptedArchive();

  const centralDirectoryOffset = getCentralDirectoryOffset(archive);
  const localHeaderOffset = getLocalHeaderOffset(archive);

  const view = new DataView(archive.buffer);

  const fileNameLength = view.getUint16(localHeaderOffset + 26, true);
  const extraFieldLength = view.getUint16(localHeaderOffset + 28, true);

  const compressedDataOffset =
    localHeaderOffset + 30 + fileNameLength + extraFieldLength;

  const compressedSize = view.getUint32(centralDirectoryOffset + 20, true);

  const trailingByte = 0x42;

  const result = new Uint8Array(archive.length + 1);

  result.set(archive.subarray(0, compressedDataOffset + compressedSize));
  result[compressedDataOffset + compressedSize] = trailingByte;
  result.set(
    archive.subarray(compressedDataOffset + compressedSize),
    compressedDataOffset + compressedSize + 1,
  );

  const resultView = new DataView(result.buffer);

  // Update compressed sizes in both ZIP headers.
  resultView.setUint32(localHeaderOffset + 18, compressedSize + 1, true);

  resultView.setUint32(centralDirectoryOffset + 20, compressedSize + 1, true);

  // Move the central directory offset forward by one byte.
  const eocdOffset = findEndOfCentralDirectoryOffset(result);

  resultView.setUint32(eocdOffset + 16, centralDirectoryOffset + 1, true);

  return result;
}

function createZip64Archive(
  archive: Uint8Array,
  mismatchEntriesOnDisk = false,
): Uint8Array {
  const originalView = new DataView(
    archive.buffer,
    archive.byteOffset,
    archive.byteLength,
  );

  const eocdOffset = findEndOfCentralDirectoryOffset(archive);

  const entriesOnDisk = originalView.getUint16(eocdOffset + 8, true);
  const totalEntries = originalView.getUint16(eocdOffset + 10, true);
  const centralDirectorySize = originalView.getUint32(eocdOffset + 12, true);
  const centralDirectoryOffset = originalView.getUint32(eocdOffset + 16, true);

  const zip64RecordSize = 56;
  const locatorSize = 20;
  const insertedSize = zip64RecordSize + locatorSize;

  const result = new Uint8Array(archive.byteLength + insertedSize);

  result.set(archive.subarray(0, eocdOffset), 0);
  result.set(archive.subarray(eocdOffset), eocdOffset + insertedSize);

  const view = new DataView(result.buffer);

  const zip64Offset = eocdOffset;
  const locatorOffset = zip64Offset + zip64RecordSize;
  const newEocdOffset = locatorOffset + locatorSize;

  // ZIP64 End of Central Directory.
  view.setUint32(zip64Offset, 0x06064b50, true);
  view.setBigUint64(zip64Offset + 4, BigInt(44), true);
  view.setUint16(zip64Offset + 12, 45, true);
  view.setUint16(zip64Offset + 14, 45, true);
  view.setUint32(zip64Offset + 16, 0, true);
  view.setUint32(zip64Offset + 20, 0, true);
  view.setBigUint64(zip64Offset + 24, BigInt(entriesOnDisk), true);
  view.setBigUint64(zip64Offset + 32, BigInt(totalEntries), true);
  view.setBigUint64(zip64Offset + 40, BigInt(centralDirectorySize), true);
  view.setBigUint64(zip64Offset + 48, BigInt(centralDirectoryOffset), true);

  // ZIP64 locator.
  view.setUint32(locatorOffset, 0x07064b50, true);
  view.setUint32(locatorOffset + 4, 0, true);
  view.setBigUint64(locatorOffset + 8, BigInt(zip64Offset), true);
  view.setUint32(locatorOffset + 16, 1, true);

  // Classic EOCD.
  view.setUint16(
    newEocdOffset + 8,
    mismatchEntriesOnDisk ? entriesOnDisk + 1 : entriesOnDisk,
    true,
  );

  view.setUint16(newEocdOffset + 10, 0xffff, true);

  return result;
}

describe("ZipArchiveInspector", () => {
  describe("inspect", () => {
    it("accepts a valid ZIP archive without required entries", () => {
      const archive = createArchive({
        "readme.txt": strToU8("Hello world"),
      });

      expect(() => inspector.inspect(archive, "archive.zip")).not.toThrow();
    });

    it("accepts a valid DOCX archive with required entries", () => {
      const archive = createDocxArchive();

      expect(() =>
        inspector.inspect(archive, "document.docx", [
          "[Content_Types].xml",
          "word/document.xml",
        ]),
      ).not.toThrow();
    });

    it("accepts required entries within the uncompressed size limit", () => {
      const archive = createArchive({
        "[Content_Types].xml": strToU8("<Types></Types>"),
        "word/document.xml": strToU8("<document></document>"),
      });

      expect(() =>
        inspector.inspect(archive, "document.docx", [
          "[Content_Types].xml",
          "word/document.xml",
        ]),
      ).not.toThrow();
    });

    it("accepts uncompressed ZIP entries", () => {
      const archive = zipSync(
        {
          "[Content_Types].xml": strToU8("<Types></Types>"),
          "word/document.xml": strToU8("<document></document>"),
        },
        { level: 0 },
      );

      expect(() =>
        inspector.inspect(archive, "document.docx", [
          "[Content_Types].xml",
          "word/document.xml",
        ]),
      ).not.toThrow();
    });

    it("accepts a valid ZIP archive using a data descriptor", () => {
      const archive = createArchiveWithDataDescriptor();

      expect(() =>
        inspector.inspect(archive, "document.docx", ["[Content_Types].xml"]),
      ).not.toThrow();
    });

    it("rejects an invalid ZIP archive", () => {
      const invalidArchive = strToU8("This is not a ZIP archive");

      expect(() =>
        inspector.inspect(invalidArchive, "document.docx", [
          "[Content_Types].xml",
          "word/document.xml",
        ]),
      ).toThrow(AttachmentInvalidFileError);
    });

    it("rejects an archive missing a required entry", () => {
      const archive = createArchive({
        "[Content_Types].xml": strToU8("<Types></Types>"),
      });

      expect(() =>
        inspector.inspect(archive, "document.docx", [
          "[Content_Types].xml",
          "word/document.xml",
        ]),
      ).toThrow(AttachmentInvalidFileError);
    });

    it("rejects an archive exceeding the uncompressed size limit", () => {
      const oversizedContent = new Uint8Array(
        ZIP_INSPECTION_LIMITS.maxUncompressedSize + 1,
      );

      const archive = createArchive({
        "[Content_Types].xml": strToU8("<Types></Types>"),
        "word/document.xml": oversizedContent,
      });

      expect(() =>
        inspector.inspect(archive, "document.docx", [
          "[Content_Types].xml",
          "word/document.xml",
        ]),
      ).toThrow(AttachmentInvalidFileError);
    });

    it("rejects an archive whose required entries exceed the combined size limit", () => {
      const halfLimit = Math.floor(
        ZIP_INSPECTION_LIMITS.maxUncompressedSize / 2,
      );

      const archive = createArchive({
        "[Content_Types].xml": new Uint8Array(halfLimit + 1),
        "word/document.xml": new Uint8Array(halfLimit),
      });

      expect(() =>
        inspector.inspect(archive, "document.docx", [
          "[Content_Types].xml",
          "word/document.xml",
        ]),
      ).toThrow(AttachmentInvalidFileError);
    });

    it("rejects a truncated ZIP archive without required entries", () => {
      const archive = createArchive({
        "readme.txt": strToU8("Hello world"),
      });

      const truncatedArchive = archive.slice(0, 10);

      expect(() => inspector.inspect(truncatedArchive, "archive.zip")).toThrow(
        AttachmentInvalidFileError,
      );
    });

    it("rejects an archive with an invalid central directory offset", () => {
      const archive = createArchive({
        "readme.txt": strToU8("Hello world"),
      });

      const corruptedArchive = new Uint8Array(archive);
      const view = new DataView(corruptedArchive.buffer);

      // Locate the End of Central Directory record.
      const eocdOffset = corruptedArchive.findIndex(
        (_, index) =>
          corruptedArchive[index] === 0x50 &&
          corruptedArchive[index + 1] === 0x4b &&
          corruptedArchive[index + 2] === 0x05 &&
          corruptedArchive[index + 3] === 0x06,
      );

      expect(eocdOffset).toBeGreaterThanOrEqual(0);

      // Corrupt the central directory offset.
      view.setUint32(eocdOffset + 16, 0, true);

      expect(() => inspector.inspect(corruptedArchive, "archive.zip")).toThrow(
        AttachmentInvalidFileError,
      );
    });

    it("rejects an archive with an incorrect central directory CRC", () => {
      const archive = createCorruptedArchive();
      const view = new DataView(archive.buffer);
      const centralDirectoryOffset = getCentralDirectoryOffset(archive);
      const localHeaderOffset = getLocalHeaderOffset(archive);

      const incorrectCrc = 0x12345678;

      // Keep local and central CRC values consistent,
      // so only the actual content checksum can detect the corruption.
      view.setUint32(centralDirectoryOffset + 16, incorrectCrc, true);
      view.setUint32(localHeaderOffset + 14, incorrectCrc, true);

      expect(() =>
        inspector.inspect(archive, "document.docx", ["[Content_Types].xml"]),
      ).toThrow(AttachmentInvalidFileError);
    });

    it("rejects an archive with inconsistent local and central CRC values", () => {
      const archive = createCorruptedArchive();
      const view = new DataView(archive.buffer);
      const localHeaderOffset = getLocalHeaderOffset(archive);

      view.setUint32(localHeaderOffset + 14, 0x12345678, true);

      expect(() =>
        inspector.inspect(archive, "document.docx", ["[Content_Types].xml"]),
      ).toThrow(AttachmentInvalidFileError);
    });

    it("rejects an archive with a mismatched local file name", () => {
      const archive = createCorruptedArchive();
      const localHeaderOffset = getLocalHeaderOffset(archive);

      // Corrupt the first character of the local file name.
      archive[localHeaderOffset + 30] = 0x58;

      expect(() =>
        inspector.inspect(archive, "document.docx", ["[Content_Types].xml"]),
      ).toThrow(AttachmentInvalidFileError);
    });

    it("rejects an archive with inconsistent local and central compression methods", () => {
      const archive = createCorruptedArchive();
      const view = new DataView(archive.buffer);
      const centralDirectoryOffset = getCentralDirectoryOffset(archive);
      const localHeaderOffset = getLocalHeaderOffset(archive);

      const centralCompression = view.getUint16(
        centralDirectoryOffset + 10,
        true,
      );

      // Force a different method in the local header.
      const incorrectCompression = centralCompression === 0 ? 8 : 0;

      view.setUint16(localHeaderOffset + 8, incorrectCompression, true);

      expect(() =>
        inspector.inspect(archive, "document.docx", ["[Content_Types].xml"]),
      ).toThrow(AttachmentInvalidFileError);
    });

    it("rejects an archive with corrupted compressed content", () => {
      const archive = createCorruptedArchive();
      const view = new DataView(archive.buffer);
      const localHeaderOffset = getLocalHeaderOffset(archive);

      const fileNameLength = view.getUint16(localHeaderOffset + 26, true);
      const extraFieldLength = view.getUint16(localHeaderOffset + 28, true);

      const compressedDataOffset =
        localHeaderOffset + 30 + fileNameLength + extraFieldLength;

      const originalByte = archive[compressedDataOffset];

      if (originalByte === undefined) {
        throw new Error("Compressed data not found");
      }

      archive[compressedDataOffset] = originalByte ^ 0xff;

      expect(() =>
        inspector.inspect(archive, "document.docx", ["[Content_Types].xml"]),
      ).toThrow(AttachmentInvalidFileError);
    });

    it("rejects a data descriptor with an incorrect CRC", () => {
      const inspector = createZipArchiveInspector();
      const archive = createArchiveWithDataDescriptor();

      const view = new DataView(
        archive.buffer,
        archive.byteOffset,
        archive.byteLength,
      );

      const descriptorOffset = getCentralDirectoryOffset(archive) - 16;
      const originalCrc = view.getUint32(descriptorOffset + 4, true);

      view.setUint32(descriptorOffset + 4, originalCrc ^ 0xffffffff, true);

      expect(() => inspector.inspect(archive, "invalid.zip")).toThrow(
        AttachmentInvalidFileError,
      );
    });

    it("rejects overlapping local file records", () => {
      const inspector = createZipArchiveInspector();

      const archive = createArchive({
        "first.txt": strToU8(""),
        "second.txt": strToU8("second"),
      });

      const view = new DataView(
        archive.buffer,
        archive.byteOffset,
        archive.byteLength,
      );

      const centralDirectoryOffset = getCentralDirectoryOffset(archive);

      const records: Array<{
        centralDirectoryOffset: number;
        localHeaderOffset: number;
      }> = [];

      let cursor = centralDirectoryOffset;

      for (let index = 0; index < 2; index++) {
        const fileNameLength = view.getUint16(cursor + 28, true);
        const extraFieldLength = view.getUint16(cursor + 30, true);
        const commentLength = view.getUint16(cursor + 32, true);

        records.push({
          centralDirectoryOffset: cursor,
          localHeaderOffset: view.getUint32(cursor + 42, true),
        });

        cursor += 46 + fileNameLength + extraFieldLength + commentLength;
      }

      records.sort(
        (first, second) => first.localHeaderOffset - second.localHeaderOffset,
      );

      const first = records[0];
      const second = records[1];

      if (!first || !second) {
        throw new Error("Expected two ZIP entries");
      }

      const firstLocalNameLength = view.getUint16(
        first.localHeaderOffset + 26,
        true,
      );

      const firstLocalExtraLength = view.getUint16(
        first.localHeaderOffset + 28,
        true,
      );

      const firstDataStart =
        first.localHeaderOffset +
        30 +
        firstLocalNameLength +
        firstLocalExtraLength;

      // Extend the first entry's data range into the second local header.
      const overlappingCompressedSize =
        second.localHeaderOffset - firstDataStart + 1;

      view.setUint32(
        first.centralDirectoryOffset + 20,
        overlappingCompressedSize,
        true,
      );

      view.setUint32(
        first.localHeaderOffset + 18,
        overlappingCompressedSize,
        true,
      );

      expect(() => inspector.inspect(archive, "overlapping.zip")).toThrow(
        AttachmentInvalidFileError,
      );
    });

    it("rejects entries with unsupported general purpose flags", () => {
      const inspector = createZipArchiveInspector();
      const archive = new Uint8Array(
        createArchive({
          "document.xml": strToU8("<document></document>"),
        }),
      );

      const view = new DataView(
        archive.buffer,
        archive.byteOffset,
        archive.byteLength,
      );

      const centralDirectoryOffset = getCentralDirectoryOffset(archive);
      const localHeaderOffset = getLocalHeaderOffset(archive);

      // Set the patched-data flag in both headers.
      view.setUint16(localHeaderOffset + 6, 0x0020, true);
      view.setUint16(centralDirectoryOffset + 8, 0x0020, true);

      expect(() => inspector.inspect(archive, "invalid.zip")).toThrow(
        AttachmentInvalidFileError,
      );
    });

    it("accepts a valid ZIP64 archive", () => {
      const inspector = createZipArchiveInspector();

      const archive = createZip64Archive(
        createArchive({
          "document.xml": strToU8("<document></document>"),
        }),
      );

      expect(() => inspector.inspect(archive, "valid.zip")).not.toThrow();
    });

    it("accepts a valid ZIP archive using a data descriptor without a signature", () => {
      const archive = createArchiveWithDataDescriptor(false);

      expect(() => inspector.inspect(archive, "document.docx")).not.toThrow();

      expect(() =>
        inspector.inspect(archive, "document.docx", ["[Content_Types].xml"]),
      ).not.toThrow();
    });

    it("rejects ZIP64 metadata inconsistent with the classic EOCD", () => {
      const inspector = createZipArchiveInspector();

      const archive = createZip64Archive(
        createArchive({
          "document.xml": strToU8("<document></document>"),
        }),
        true,
      );

      expect(() => inspector.inspect(archive, "invalid.zip")).toThrow(
        AttachmentInvalidFileError,
      );
    });

    it("rejects entries requiring unsupported ZIP64 sizes", () => {
      const inspector = createZipArchiveInspector();

      const archive = new Uint8Array(
        createArchive({
          "document.xml": strToU8("<document></document>"),
        }),
      );

      const view = new DataView(
        archive.buffer,
        archive.byteOffset,
        archive.byteLength,
      );

      const centralDirectoryOffset = getCentralDirectoryOffset(archive);

      // ZIP64 sentinel for the compressed size.
      view.setUint32(centralDirectoryOffset + 20, 0xffffffff, true);

      expect(() => inspector.inspect(archive, "unsupported.zip")).toThrow(
        AttachmentInvalidFileError,
      );
    });

    it("rejects an archive containing duplicate required entries", () => {
      const archive = createArchiveWithDuplicateEntry(
        "word/document.xml",
        strToU8("<document></document>"),
        strToU8("<duplicate></duplicate>"),
      );

      expect(() =>
        inspector.inspect(archive, "document.docx", ["word/document.xml"]),
      ).toThrow(AttachmentInvalidFileError);
    });

    it("rejects trailing data after a valid DEFLATE stream", () => {
      const archive = createArchiveWithTrailingCompressedData();

      expect(() =>
        inspector.inspect(archive, "document.docx", ["[Content_Types].xml"]),
      ).toThrow(AttachmentInvalidFileError);
    });
  });
});
