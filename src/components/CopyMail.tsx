"use client";

import { Check } from "lucide-react";
import { useState } from "react";

export function CopyMail({ email }: { email: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className="btn btn--light btn--large"
      onClick={async () => {
        await navigator.clipboard.writeText(email);
        setDone(true);
      }}
    >
      {done && <Check size={20} />}
      {done ? "Көшірілді, мұғалімге жіберіңіз" : "Gmail мекенжайын көшіру"}
    </button>
  );
}
