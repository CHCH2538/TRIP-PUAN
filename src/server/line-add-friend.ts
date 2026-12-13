import "server-only";
import { readLineAddFriendUrl } from "./env";

/** The bot's LINE add-friend link for pages to show, or null when LINE_ADD_FRIEND_URL isn't set. */
export const lineAddFriendUrl = (): string | null => readLineAddFriendUrl();
