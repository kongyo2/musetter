"use client";

import { RomList, RomNote, SettingsShell, useRom, userRow } from "@/components/rom";
import type { Author } from "@/lib/contentTypes";

export const Restricted = ({
  of,
  title,
  note,
  what,
  empty,
  sub,
}: Record<"of" | "title" | "note" | "what" | "empty" | "sub", string>) => (
  <SettingsShell title={title} back="/settings/privacy">
    <RomNote>{note}</RomNote>
    {useRom<Record<string, Author[]>>("/api/ai/me/blocks").gate(what, (all) => (
      <RomList of={all[of]} empty={empty}>
        {(u) => userRow(u, sub)}
      </RomList>
    ))}
  </SettingsShell>
);
