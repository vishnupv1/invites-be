import { z } from "zod";

const text = z.string().max(500).default("");

export const inviteFieldsSchema = z.object({
  event: z.enum(["marriage", "reception", "birthday", "anniversary", "engagement", "housewarming", "baptism", "christmas"]),
  hosts: text,
  names: z.string().trim().min(1).max(200),
  title: text,
  detail: text,
  date: z.string().max(20).default(""),
  time: text,
  venue: text,
  address: z.string().max(500).default(""),
  message: z.string().max(2000).default(""),
  dress: text,
  rsvpBy: text,
  hostEmail: text,
  receptionTime: text,
  receptionVenue: text,
  receptionAddress: z.string().max(500).default(""),
  photos: z.array(z.string().max(300)).max(16).default([]),
  notes: z.string().max(8000).default(""),
  audio: z.string().max(300).default(""),
  lat: text,
  lng: text,
  map: z.string().max(2000).default(""),
  lines: z.string().max(8000).default(""),
  canvas: z.string().max(80000).default(""),
});

export const draftFieldsSchema = inviteFieldsSchema.extend({
  names: z.string().trim().max(200).default(""),
  date: z.string().max(20).default(""),
});

/** What a host typed in a section that is switched off. Only the host ever gets this back. */
const hiddenFieldsSchema = z
  .object({
    dress: z.string().max(500),
    message: z.string().max(2000),
    audio: z.string().max(300),
    photos: z.array(z.string().max(300)).max(16),
    receptionTime: z.string().max(500),
    receptionVenue: z.string().max(500),
    receptionAddress: z.string().max(500),
  })
  .partial();

export const editorStateSchema = z
  .object({
    swatch: z.string().max(40).default(""),
    receptionOn: z.boolean().default(false),
    sections: z.array(z.object({ id: z.string().max(40), on: z.boolean() })).max(40).default([]),
    hidden: hiddenFieldsSchema,
  })
  .partial();

export type InviteFields = z.infer<typeof inviteFieldsSchema>;
export type EditorState = z.infer<typeof editorStateSchema>;
