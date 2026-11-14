"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { getAuthClient } from "@/lib/auth/client";

export function SignOutButton() {
  const [pending, setPending] = useState(false);

  async function signOut() {
    setPending(true);
    try {
      await (await getAuthClient()).signOut();
    } finally {
      window.location.assign("/masuk");
    }
  }

  return (
    <Button variant="outline" onClick={signOut} disabled={pending}>
      {pending ? "Keluar…" : "Keluar"}
    </Button>
  );
}
