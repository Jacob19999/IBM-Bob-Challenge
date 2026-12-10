export async function isClerkGuest() {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) return false;
  const { auth } = await import("@clerk/nextjs/server");
  return !(await auth()).userId;
}
