import * as React from "react";

/**
 * Small pictures of players as they really look, which the 3D picture beside the list takes. They
 * stay until the page is closed, so each is only drawn again when its player or the cap changes.
 */
type Photo = {
  /** What it shows: the look and the cap. */
  of: string;
  /** Null when it couldn't be taken. */
  url: string | null;
};

/** A few teams' worth, at about 5 KB each. */
const MOST_KEPT = 200;
const photos = new Map<string, Photo>();
const listeners = new Set<() => void>();
/** Whether there is a 3D picture that takes them. */
let isTaking = false;

const tell = () => listeners.forEach((listener) => listener());
const listen = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const hasPhoto = (person: string, of: string): boolean => photos.get(person)?.of === of;

export const keepPhoto = (person: string, photo: Photo): void => {
  photos.delete(person);
  photos.set(person, photo);
  if (photos.size > MOST_KEPT) photos.delete(photos.keys().next().value!);
  tell();
};

export const takePhotos = (taking: boolean): void => {
  if (isTaking === taking) return;
  isTaking = taking;
  tell();
};

/**
 * The photo of one player, by team and player id. "coming" while it is on its way, and null when
 * there won't be one. The one from before a change stays until the new one is there.
 */
export const usePlayerPhoto = (person: string): string | null =>
  React.useSyncExternalStore(listen, () => {
    const photo = photos.get(person);
    return photo ? photo.url : isTaking ? "coming" : null;
  });
