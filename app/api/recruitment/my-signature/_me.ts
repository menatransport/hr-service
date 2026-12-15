import { readSessionUser } from "@/lib/auth/session";

/** เจ้าของลายเซ็นของฉัน — จาก session เสมอ */
export async function me() {
  const user = await readSessionUser();
  if (!user) return null;
  return { employeeId: user.employeeId, name: user.name || user.employeeId, position: user.position };
}
