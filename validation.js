// Input rules (zod). Every request body and query string is checked here before it
// reaches the database. Unknown fields are ignored.
import { z } from "zod";
import { HttpError } from "./http.js";
import { isRealDate, isValidTimezone } from "./services/dates.js";

export const uuid = z.string().uuid("Invalid id.");
export const idSchema = z.object({ id: uuid });
export const taskIdParams = z.object({ taskId: uuid });
export const dateString = z.string().refine(isRealDate, "Use a real date in YYYY-MM-DD format.");

const email = z.string().trim().toLowerCase().email("Enter a valid email address.").max(254, "Email is too long.");
const password = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(128, "Password must be at most 128 characters.");
const displayName = z.string().trim().max(60, "Name must be at most 60 characters.");
const timezone = z.string().trim().min(1).max(64).refine(isValidTimezone, "Unknown timezone.");

export const registerSchema = z.object({
  email,
  password,
  displayName: displayName.optional(),
  timezone: timezone.optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, "Enter your email.").max(254),
  password: z.string().min(1, "Enter your password.").max(128),
});

export const profilePatchSchema = z
  .object({ displayName: displayName.nullable().optional(), timezone: timezone.optional() })
  .refine((v) => Object.keys(v).length > 0, "Nothing to update.");

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password.").max(128),
  newPassword: password,
});

const title = z.string().trim().min(1, "Give your task a title.").max(200, "Title must be at most 200 characters.");

export const taskCreateSchema = z.object({
  title,
  dueDate: dateString.nullable().optional(),
  groupId: uuid.nullable().optional(),
});

export const taskPatchSchema = z
  .object({
    title: title.optional(),
    dueDate: dateString.nullable().optional(),
    groupId: uuid.nullable().optional(),
    completed: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "Nothing to update.");

export const taskListQuery = z.object({
  status: z.enum(["all", "open", "done"]).optional(),
  groupId: z.union([uuid, z.literal("none")]).optional(),
});

export const blockSchema = z
  .object({
    date: dateString,
    startMin: z.number().int().min(0).max(1439),
    lengthMin: z.number().int().min(1).max(1440),
  })
  .refine((v) => v.startMin + v.lengthMin <= 1440, "The block must end by midnight.");

export const groupCreateSchema = z.object({
  name: z.string().trim().min(1, "Give your group a name.").max(80, "Name must be at most 80 characters."),
  type: z.enum(["course", "goal"], { message: "Type must be course or goal." }),
});

export const top3AddSchema = z.object({ taskId: uuid, date: dateString.optional() });

export const dateQuery = z.object({ date: dateString.optional(), asOf: dateString.optional() });

export const historyQuery = z.object({
  days: z.coerce.number().int().min(1).max(365).optional(),
  asOf: dateString.optional(),
});

// Checks data against a schema. Throws a 400 with a clear message if it does not fit.
export function parse(schema, data) {
  const result = schema.safeParse(data ?? {});
  if (result.success) return result.data;
  const fields = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join(".") || "_";
    if (!fields[key]) fields[key] = issue.message;
  }
  const first = result.error.issues[0];
  const where = first.path.length ? `${first.path.join(".")}: ` : "";
  throw new HttpError(400, "VALIDATION_ERROR", `${where}${first.message}`, fields);
}
