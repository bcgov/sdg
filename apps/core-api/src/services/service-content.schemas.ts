import { SERVICE_ANSWERS } from '@repo/database';
import { z } from 'zod';

import { codedSchema, knownCode } from '../code-lists/code-list.js';
import { CODE_LISTS } from '../code-lists/code-lists.js';
import { enteredText } from '../common/entered-text.js';
import { httpsUrl } from '../common/https-url.js';
import { idSchema } from '../common/id-schema.js';
import { DESCRIPTION_MAX, localizedText, localizedTextSchema, NAME_MAX, TEXT_MAX } from '../common/localized-text.js';

/** Rows in each repeating section (KTD8). */
export const ROWS_MAX = 15;
/** Shorter than other text, so that the largest draft in English fits the 100 KB a request body can hold. */
export const TELEPHONE_MAX = 50;
/** A contact's purpose is a short heading, for the same reason. */
const PURPOSE_MAX = 90;
export const EMAIL_MAX = 254;
/** `hasCost` is stored as numeric(10, 2). */
const COST_MAX = 99_999_999.99;

const ONE_ANSWER = 'Choose an entry from the list or add a custom name, not both';
const EMPTY_COST = 'Enter an amount or a description';
const EMPTY_CONTACT = 'Enter a telephone number, an email address or a contact page';
const NO_PURPOSE = 'Say what this contact is for, since there is more than one';
const REPEATED = 'Choose each entry only once';
const NOT_LISTED = 'Remove the entries, or choose the answer that lists them';

/** A single value that can be left empty: null and leaving it out mean the same. */
const optional = <T extends z.ZodType>(schema: T) => schema.nullable().default(null);
const rows = <T extends z.ZodType>(schema: T) => z.array(schema).max(ROWS_MAX).default([]);
/** Codes or ids, each at most once. */
const choices = <T extends z.ZodType<string>>(schema: T) =>
  rows(schema).refine((ids) => new Set(ids).size === ids.length, REPEATED);

const nameText = localizedText(NAME_MAX);
const text = optional(localizedText(TEXT_MAX));

export const serviceNameSchema = nameText;

/** One processing time: minutes, hours, days, months or years. Weeks are sent as days. */
const processingTime = z
  .string()
  .regex(/^P([1-9]\d{0,3}[DMY]|T[1-9]\d{0,3}[HM])$/, 'Enter a number and one unit, such as P10D for 10 days');

const answers = z.object({
  holdsRequirement: optional(z.enum(SERVICE_ANSWERS)),
  hasInputType: optional(z.enum(SERVICE_ANSWERS)),
  hasCost: optional(z.enum(SERVICE_ANSWERS)),
});
type AnsweredSection = keyof z.output<typeof answers>;
const ANSWERED_SECTIONS: readonly AnsweredSection[] = ['holdsRequirement', 'hasInputType', 'hasCost'];

const NO_ANSWERS = { holdsRequirement: null, hasInputType: null, hasCost: null };

/**
 * A draft's whole content as a save sends it: CPSV-AP's PublicService by its JSON-LD names, SDG's additions under `sdg`
 * (R1, R2, R7, KTD7). Only the name is required (R8). Retired codes pass here, because one the draft already holds can
 * stay (`service-content-rules.ts`).
 */
export const serviceContentInputSchema = z
  .object({
    name: nameText,
    description: optional(localizedText(DESCRIPTION_MAX)),
    hasCompetentAuthority: choices(idSchema),
    addressee: choices(knownCode(CODE_LISTS.audiences)),
    spatial: choices(knownCode(CODE_LISTS.regions)),
    isGroupedBy: choices(knownCode(CODE_LISTS.events)),
    hasChannel: rows(
      z.object({
        type: knownCode(CODE_LISTS.accessTypes),
        description: text,
        openingHours: text,
        sdg: z.object({ accessURL: optional(httpsUrl) }).default({ accessURL: null }),
      }),
    ),
    holdsRequirement: rows(z.object({ type: knownCode(CODE_LISTS.eligibilityTypes), description: text })),
    hasInputType: rows(
      z
        .object({
          type: optional(knownCode(CODE_LISTS.documentTypes)),
          description: text,
          sdg: z.object({ customName: optional(nameText) }).default({ customName: null }),
        })
        .refine(({ type, sdg }) => (type === null) !== (sdg.customName === null), ONE_ANSWER),
    ),
    hasCost: rows(
      z
        .object({ hasValue: optional(z.number().min(0).max(COST_MAX).multipleOf(0.01)), description: text })
        .refine(({ hasValue, description }) => hasValue !== null || description !== null, EMPTY_COST),
    ),
    processingTime: optional(processingTime),
    produces: rows(z.object({ type: knownCode(CODE_LISTS.resultTypes), name: nameText, description: text })),
    contactPoint: rows(
      z
        .object({
          hasTelephone: optional(enteredText().trim().min(1).max(TELEPHONE_MAX)),
          hasEmail: optional(z.string().trim().max(EMAIL_MAX).pipe(z.email())),
          contactPage: optional(httpsUrl),
          openingHours: text,
          sdg: z.object({ purpose: optional(localizedText(PURPOSE_MAX)) }).default({ purpose: null }),
        })
        .refine((contact) => contact.hasTelephone ?? contact.hasEmail ?? contact.contactPage, EMPTY_CONTACT),
    ).superRefine((contacts, context) => {
      if (contacts.length < 2) return;
      for (const [index, { sdg }] of contacts.entries()) {
        if (sdg.purpose === null) {
          context.addIssue({ code: 'custom', path: [index, 'sdg', 'purpose'], message: NO_PURPOSE });
        }
      }
    }),
    hasLegalResource: rows(z.object({ name: nameText, url: optional(httpsUrl) })),
    relatedService: choices(idSchema),
    sdg: z.object({ answers: answers.default(NO_ANSWERS) }).default({ answers: NO_ANSWERS }),
  })
  .superRefine((content, context) => {
    for (const section of ANSWERED_SECTIONS) {
      if (content.sdg.answers[section] !== 'listed' && content[section].length > 0) {
        context.addIssue({ code: 'custom', path: [section], message: NOT_LISTED });
      }
    }
  });
export type ServiceContentInput = z.input<typeof serviceContentInputSchema>;
export type ServiceContentBody = z.output<typeof serviceContentInputSchema>;

const localized = localizedTextSchema.nullable();
const answer = z.enum(SERVICE_ANSWERS).nullable();

/** A version's content as responses give it: codes with their labels, organizations and services with their names. */
export const serviceContentSchema = z.object({
  name: localizedTextSchema,
  description: localized,
  hasCompetentAuthority: z.array(
    z.object({ id: z.uuid(), prefLabel: localizedTextSchema, homepage: z.string().nullable(), retired: z.boolean() }),
  ),
  addressee: z.array(codedSchema),
  spatial: z.array(codedSchema),
  isGroupedBy: z.array(codedSchema),
  hasChannel: z.array(
    z.object({
      type: codedSchema,
      description: localized,
      openingHours: localized,
      sdg: z.object({ accessURL: z.string().nullable() }),
    }),
  ),
  holdsRequirement: z.array(z.object({ type: codedSchema, description: localized })),
  hasInputType: z.array(
    z.object({
      type: codedSchema.nullable(),
      description: localized,
      sdg: z.object({ customName: localized }),
    }),
  ),
  hasCost: z.array(z.object({ hasValue: z.number().nullable(), currency: z.literal('CAD'), description: localized })),
  processingTime: z.string().nullable(),
  produces: z.array(z.object({ type: codedSchema, name: localizedTextSchema, description: localized })),
  contactPoint: z.array(
    z.object({
      hasTelephone: z.string().nullable(),
      hasEmail: z.string().nullable(),
      contactPage: z.string().nullable(),
      openingHours: localized,
      sdg: z.object({ purpose: localized }),
    }),
  ),
  hasLegalResource: z.array(z.object({ name: localizedTextSchema, url: z.string().nullable() })),
  /** `available`: residents can read it now. The name is the published one, never a draft's. */
  relatedService: z.array(z.object({ id: z.uuid(), name: localizedTextSchema, available: z.boolean() })),
  sdg: z.object({ answers: z.object({ holdsRequirement: answer, hasInputType: answer, hasCost: answer }) }),
});
export type ServiceContent = z.infer<typeof serviceContentSchema>;
