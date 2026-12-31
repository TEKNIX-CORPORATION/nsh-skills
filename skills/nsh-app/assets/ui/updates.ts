// From the nsh-app kit; this copy is yours to change.
/** What somebody hears who asks whether there is a newer version. */
export type UpdateAnswer =
  | { code: "not_set_up" }
  | { code: "up_to_date" }
  | { code: "available"; version: string }
  | { code: "failed" };

/** Where newer versions of this app come from. Screens know this and nothing of who brings them. */
export interface Updates {
  /** Known without asking anybody. False exactly where `check` answers `not_set_up`. */
  readonly isSetUp: boolean;
  check(): Promise<UpdateAnswer>;
}

/** PLACEHOLDER: this app does not update itself. What does goes into a file of its own, and is named here in its place. */
export const updates: Updates = { isSetUp: false, check: async () => ({ code: "not_set_up" }) };
