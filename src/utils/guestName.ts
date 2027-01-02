// Shared by the client and server.

/** Every guest's name starts with this; Clerk usernames can't contain a '.'. */
export const GUEST_NAME_PREFIX = 'guest.';

// not counting the prefix
export const GUEST_NAME_MIN_LENGTH = 2;
export const GUEST_NAME_MAX_LENGTH = 16;
