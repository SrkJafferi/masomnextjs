import { z } from "zod";

const loginErrors = {
  email: "Enter a valid email address.",
  password: "Password is required.",
  credentials: "Incorrect email or password.",
} as const;

export type LoginError = keyof typeof loginErrors;

export function getLoginError(code: unknown): string | undefined {
  return typeof code === "string" && Object.hasOwn(loginErrors, code)
    ? loginErrors[code as LoginError]
    : undefined;
}

export const loginSchema = z.object({
  email: z.email({ message: loginErrors.email }),
  password: z.string().min(1, { message: loginErrors.password }),
});

export type LoginInput = z.infer<typeof loginSchema>;
