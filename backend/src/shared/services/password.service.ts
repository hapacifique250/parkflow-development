import bcrypt from "bcryptjs";
import { config } from "@/config/env.js";

export const hashPassword = (plain: string): Promise<string> =>
  bcrypt.hash(plain, config.auth.bcryptRounds);

export const verifyPassword = (plain: string, hash: string): Promise<boolean> =>
  bcrypt.compare(plain, hash);

let dummyHash: Promise<string> | undefined;

/**
 * Burns the same CPU time as a real comparison. Called when the account does
 * not exist so response timing cannot be used to discover registered users.
 */
export const verifyDummyPassword = async (plain: string): Promise<void> => {
  dummyHash ??= bcrypt.hash("parkflow-dummy-password", config.auth.bcryptRounds);
  await bcrypt.compare(plain, await dummyHash);
};
