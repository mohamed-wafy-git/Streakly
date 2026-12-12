// Password hashing with Argon2id. Plain passwords are never stored or logged.
import { hash, verify } from "@node-rs/argon2";

// Argon2id with the memory and time costs recommended by OWASP (19 MiB, 2 passes).
// The library's default algorithm is Argon2id, so the hash starts with "$argon2id$".
const OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

export const hashPassword = (password) => hash(password, OPTIONS);

let dummyHash;

// Checks a password. If there is no stored hash (unknown email) we still do the same
// amount of work, so response time does not reveal whether an email is registered.
export async function verifyPassword(storedHash, password) {
  if (!storedHash) {
    dummyHash ??= await hash("this-is-not-a-real-password", OPTIONS);
    await verify(dummyHash, password).catch(() => false);
    return false;
  }
  try {
    return await verify(storedHash, password);
  } catch {
    return false;
  }
}
