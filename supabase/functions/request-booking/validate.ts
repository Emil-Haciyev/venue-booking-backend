export interface BookingRequest {
  hall_id: number;
  starts_at: string;
  ends_at: string;
  guests: number;
  customer_name: string;
  customer_phone: string;
}

type Validation = { data: BookingRequest } | { error: string };

const HOUR = 60 * 60 * 1000;
// The offset is required: "18:00" alone means different moments in Baku and Riga.
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

function parseTime(value: unknown): Date | null {
  if (typeof value !== "string" || !DATE_TIME.test(value)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function isPositiveInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) > 0;
}

export function validate(body: Record<string, unknown>, now = new Date()): Validation {
  const { hall_id, guests } = body;
  if (!isPositiveInteger(hall_id)) return { error: "hall_id must be a whole number" };
  if (!isPositiveInteger(guests) || guests > 10_000) {
    return { error: "guests must be a whole number from 1 to 10000" };
  }

  const start = parseTime(body.starts_at);
  const end = parseTime(body.ends_at);
  if (!start || !end) {
    return { error: "starts_at and ends_at must look like 2027-06-12T18:00:00+04:00" };
  }
  if (start <= now) return { error: "starts_at must be in the future" };
  if (end <= start) return { error: "ends_at must be after starts_at" };
  if (end.getTime() - start.getTime() > 24 * HOUR) {
    return { error: "A booking can last 24 hours at most" };
  }

  const name = typeof body.customer_name === "string" ? body.customer_name.trim() : "";
  if (name.length < 2 || name.length > 100) {
    return { error: "customer_name must have 2 to 100 characters" };
  }

  const phone = typeof body.customer_phone === "string"
    ? body.customer_phone.replace(/[\s()-]/g, "")
    : "";
  if (!/^\+?[0-9]{7,15}$/.test(phone)) {
    return { error: "customer_phone must be a phone number such as +994 50 123 45 67" };
  }

  return {
    data: {
      hall_id,
      starts_at: start.toISOString(),
      ends_at: end.toISOString(),
      guests,
      customer_name: name,
      customer_phone: phone,
    },
  };
}
