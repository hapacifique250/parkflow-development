import { describe, it, expect } from "@jest/globals";
import {
  generateSlotNumbers,
  isValidManualSlotStatusTransition,
  hasSlotSessionHistory,
} from "@/modules/slots/slot.utils.js";
import {
  CreateSlotSchema,
  BulkCreateSlotsSchema,
  UpdateSlotSchema,
  SlotIdParamSchema,
} from "@/modules/slots/slot.types.js";
import {
  CreateLotSchema,
  UpdateLotSchema,
  LotIdParamSchema,
} from "@/modules/lots/lot.types.js";
import { parseWith } from "@/utils/validate.js";

describe("generateSlotNumbers", () => {
  it("generates formatted slot numbers with prefix and zero padding", () => {
    const result = generateSlotNumbers({
      prefix: "A-",
      start: 1,
      count: 4,
      padLength: 3,
    });
    expect(result).toEqual(["A-001", "A-002", "A-003", "A-004"]);
  });

  it("generates slot numbers without prefix and without padding", () => {
    const result = generateSlotNumbers({
      start: 10,
      count: 3,
    });
    expect(result).toEqual(["10", "11", "12"]);
  });

  it("preserves number width if number length exceeds padLength", () => {
    const result = generateSlotNumbers({
      prefix: "B",
      start: 100,
      count: 2,
      padLength: 2,
    });
    expect(result).toEqual(["B100", "B101"]);
  });

  it("handles the minimum boundary count of 1", () => {
    const result = generateSlotNumbers({
      prefix: "MIN-",
      start: 0,
      count: 1,
      padLength: 2,
    });
    expect(result).toEqual(["MIN-00"]);
  });

  it("handles the maximum boundary count of 500", () => {
    const result = generateSlotNumbers({
      prefix: "MAX-",
      start: 1,
      count: 500,
      padLength: 3,
    });
    expect(result).toHaveLength(500);
    expect(result[0]).toBe("MAX-001");
    expect(result[499]).toBe("MAX-500");
  });

  it("rejects count below 1", () => {
    expect(() =>
      generateSlotNumbers({
        start: 1,
        count: 0,
      })
    ).toThrow(expect.objectContaining({ code: "VALIDATION_FAILED" }));
  });

  it("rejects count above 500", () => {
    expect(() =>
      generateSlotNumbers({
        start: 1,
        count: 501,
      })
    ).toThrow(expect.objectContaining({ code: "VALIDATION_FAILED" }));
  });

  it("rejects negative start index", () => {
    expect(() =>
      generateSlotNumbers({
        start: -1,
        count: 10,
      })
    ).toThrow(expect.objectContaining({ code: "VALIDATION_FAILED" }));
  });
});

describe("isValidManualSlotStatusTransition", () => {
  it("allows transition from AVAILABLE to OUT_OF_SERVICE", () => {
    expect(isValidManualSlotStatusTransition("AVAILABLE", "OUT_OF_SERVICE")).toBe(true);
  });

  it("allows transition from OUT_OF_SERVICE to AVAILABLE", () => {
    expect(isValidManualSlotStatusTransition("OUT_OF_SERVICE", "AVAILABLE")).toBe(true);
  });

  it("allows idempotent no-op transitions for manual states", () => {
    expect(isValidManualSlotStatusTransition("AVAILABLE", "AVAILABLE")).toBe(true);
    expect(isValidManualSlotStatusTransition("OUT_OF_SERVICE", "OUT_OF_SERVICE")).toBe(true);
  });

  it("strictly rejects setting OCCUPIED manually from AVAILABLE or OUT_OF_SERVICE", () => {
    expect(isValidManualSlotStatusTransition("AVAILABLE", "OCCUPIED")).toBe(false);
    expect(isValidManualSlotStatusTransition("OUT_OF_SERVICE", "OCCUPIED")).toBe(false);
  });

  it("strictly rejects transitions away from OCCUPIED", () => {
    expect(isValidManualSlotStatusTransition("OCCUPIED", "AVAILABLE")).toBe(false);
    expect(isValidManualSlotStatusTransition("OCCUPIED", "OUT_OF_SERVICE")).toBe(false);
    expect(isValidManualSlotStatusTransition("OCCUPIED", "OCCUPIED")).toBe(false);
  });
});

describe("hasSlotSessionHistory", () => {
  it("returns false as parking_sessions table is not yet implemented", async () => {
    const hasHistory = await hasSlotSessionHistory("some-uuid");
    expect(hasHistory).toBe(false);
  });
});

describe("Lot and Slot Schema Validations", () => {
  describe("CreateLotSchema", () => {
    it("accepts valid lot input with default status", () => {
      const parsed = parseWith(CreateLotSchema, {
        name: " Downtown Hub ",
      });
      expect(parsed.name).toBe("Downtown Hub");
      expect(parsed.status).toBe("ACTIVE");
    });

    it("rejects unknown extra fields", () => {
      expect(() =>
        parseWith(CreateLotSchema, {
          name: "Downtown Hub",
          unknownProperty: "malicious",
        })
      ).toThrow(expect.objectContaining({ code: "VALIDATION_FAILED" }));
    });

    it("rejects empty lot name", () => {
      expect(() =>
        parseWith(CreateLotSchema, {
          name: "   ",
        })
      ).toThrow(expect.objectContaining({ code: "VALIDATION_FAILED" }));
    });
  });

  describe("UpdateLotSchema", () => {
    it("rejects empty payload when no fields are provided", () => {
      expect(() => parseWith(UpdateLotSchema, {})).toThrow(
        expect.objectContaining({ code: "VALIDATION_FAILED" })
      );
    });

    it("rejects unknown extra fields", () => {
      expect(() =>
        parseWith(UpdateLotSchema, {
          name: "New Name",
          invalidProp: 123,
        })
      ).toThrow(expect.objectContaining({ code: "VALIDATION_FAILED" }));
    });
  });

  describe("CreateSlotSchema", () => {
    it("accepts valid slot input with default vehicleType ANY", () => {
      const parsed = parseWith(CreateSlotSchema, {
        slotNumber: " A-01 ",
      });
      expect(parsed.slotNumber).toBe("A-01");
      expect(parsed.vehicleType).toBe("ANY");
    });

    it("rejects unknown extra fields", () => {
      expect(() =>
        parseWith(CreateSlotSchema, {
          slotNumber: "A-01",
          extraField: "nope",
        })
      ).toThrow(expect.objectContaining({ code: "VALIDATION_FAILED" }));
    });
  });

  describe("BulkCreateSlotsSchema", () => {
    it("accepts valid bulk configuration", () => {
      const parsed = parseWith(BulkCreateSlotsSchema, {
        prefix: "B-",
        start: 1,
        count: 50,
        padLength: 3,
        vehicleType: "CAR",
      });
      expect(parsed.prefix).toBe("B-");
      expect(parsed.count).toBe(50);
      expect(parsed.vehicleType).toBe("CAR");
    });

    it("rejects count exceeding 500", () => {
      expect(() =>
        parseWith(BulkCreateSlotsSchema, {
          start: 1,
          count: 501,
        })
      ).toThrow(expect.objectContaining({ code: "VALIDATION_FAILED" }));
    });

    it("rejects unknown extra fields", () => {
      expect(() =>
        parseWith(BulkCreateSlotsSchema, {
          start: 1,
          count: 10,
          unexpectedKey: true,
        })
      ).toThrow(expect.objectContaining({ code: "VALIDATION_FAILED" }));
    });
  });

  describe("UpdateSlotSchema", () => {
    it("rejects empty update payload", () => {
      expect(() => parseWith(UpdateSlotSchema, {})).toThrow(
        expect.objectContaining({ code: "VALIDATION_FAILED" })
      );
    });

    it("rejects unknown extra fields", () => {
      expect(() =>
        parseWith(UpdateSlotSchema, {
          vehicleType: "TRUCK",
          hacked: true,
        })
      ).toThrow(expect.objectContaining({ code: "VALIDATION_FAILED" }));
    });
  });

  describe("UUID Parameter Schemas", () => {
    it("accepts valid UUIDs and rejects invalid formats", () => {
      const validUuid = "123e4567-e89b-12d3-a456-426614174000";
      expect(parseWith(LotIdParamSchema, { lotId: validUuid }).lotId).toBe(validUuid);
      expect(parseWith(SlotIdParamSchema, { slotId: validUuid }).slotId).toBe(validUuid);

      expect(() => parseWith(LotIdParamSchema, { lotId: "not-a-uuid" })).toThrow(
        expect.objectContaining({ code: "VALIDATION_FAILED" })
      );
      expect(() => parseWith(SlotIdParamSchema, { slotId: "12345" })).toThrow(
        expect.objectContaining({ code: "VALIDATION_FAILED" })
      );
    });
  });
});
