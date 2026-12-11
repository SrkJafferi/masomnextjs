"use client";

import { LogOutIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { ADMIN_SESSION_PATH } from "@/features/auth/paths";

export function SignOutButton() {
  const [pending, setPending] = useState(false);
  return (
    <form action={ADMIN_SESSION_PATH} method="post" onSubmit={() => setPending(true)}>
      <input type="hidden" name="intent" value="sign-out" />
      <Button type="submit" variant="outline" size="sm" disabled={pending}>
        <LogOutIcon className="size-4" />
        {pending ? "Signing out…" : "Sign out"}
      </Button>
    </form>
  );
}
