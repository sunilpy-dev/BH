import {
  SpecialistHandoffInputSchema,
  type SpecialistExecutionContext,
  type SpecialistHandoffOutput,
  type SpecialistRegistry,
} from "../types";
import { handleKabirSpecialist } from "./kabir";
import { handleLilicSpecialist } from "./lilic";
import { handlePlutoSpecialist } from "./pluto";
import { handleUziSpecialist } from "./uzi";

export const SPECIALIST_REGISTRY: SpecialistRegistry = {
  LILIC: handleLilicSpecialist,
  PLUTO: handlePlutoSpecialist,
  KABIR: handleKabirSpecialist,
  UZI: handleUziSpecialist,
};

/**
 * Executes the selected specialist handler after Zod input validation.
 */
export async function delegateToSpecialist(
  studentId: string,
  rawInput: unknown,
  deps?: SpecialistExecutionContext["deps"]
): Promise<SpecialistHandoffOutput> {
  const parsed = SpecialistHandoffInputSchema.parse(rawInput);
  const handler = SPECIALIST_REGISTRY[parsed.specialist];

  const ctx: SpecialistExecutionContext = {
    studentId,
    question: parsed.question,
    reason: parsed.reason,
    subject: parsed.subject,
    ...(deps ? { deps } : {}),
  };

  return handler(ctx);
}

export {
  handleKabirSpecialist,
  handleLilicSpecialist,
  handlePlutoSpecialist,
  handleUziSpecialist,
};
