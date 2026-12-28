import { z } from "zod";

export const metaTokenResponseSchema = z.object({
  access_token: z.string().min(1),
  token_type: z.string().optional(),
  expires_in: z.number().int().nonnegative().optional(),
});

export type MetaTokenResponseDto = z.infer<typeof metaTokenResponseSchema>;

export const metaUserIdentityResponseSchema = z.object({
  id: z.string().min(1),
  name: z.string().optional(),
});

export type MetaUserIdentityResponseDto = z.infer<typeof metaUserIdentityResponseSchema>;

export const metaPermissionItemSchema = z.object({
  permission: z.string().min(1),
  status: z.string().min(1),
});

export const metaPermissionsResponseSchema = z.object({
  data: z.array(metaPermissionItemSchema),
});

export type MetaPermissionsResponseDto = z.infer<typeof metaPermissionsResponseSchema>;

export const metaErrorEnvelopeSchema = z.object({
  error: z.object({
    message: z.string().optional(),
    type: z.string().optional(),
    code: z.number().optional(),
    error_subcode: z.number().optional(),
    fbtrace_id: z.string().optional(),
  }),
});

export type MetaErrorEnvelopeDto = z.infer<typeof metaErrorEnvelopeSchema>;

export const metaAdAccountSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(1),
  currency: z.string().trim().optional(),
  timezone_name: z.string().trim().optional(),
  account_status: z.number().int().optional(),
});

export type MetaAdAccountDto = z.infer<typeof metaAdAccountSchema>;

export const metaAdAccountsPageSchema = z.object({
  data: z.array(metaAdAccountSchema),
  paging: z
    .object({
      cursors: z
        .object({
          before: z.string().optional(),
          after: z.string().optional(),
        })
        .optional(),
      next: z.string().optional(),
    })
    .optional(),
});

export type MetaAdAccountsPageDto = z.infer<typeof metaAdAccountsPageSchema>;
