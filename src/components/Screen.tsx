import { ViewTransition } from "react";

/** iPhone-дағыдай: ішке кіргенде бет оңнан келеді, оралғанда кері жылжиды. */
const MOVE = { "nav-forward": "push", "nav-back": "pop", default: "none" };

export function Screen({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter={MOVE} exit={MOVE} default="none">
      {children}
    </ViewTransition>
  );
}

export const FORWARD = ["nav-forward"];
export const BACK = ["nav-back"];
