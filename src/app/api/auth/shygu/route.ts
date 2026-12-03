import { NextResponse } from "next/server";
import { route } from "@/lib/access";
import { signOut } from "@/lib/auth/session";
import { env } from "@/lib/env";

export const POST = route(async () => {
  await signOut();
  return NextResponse.redirect(`${env.appUrl}/kiru`, 303);
});
