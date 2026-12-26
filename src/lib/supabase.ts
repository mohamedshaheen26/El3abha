import "react-native-url-polyfill/auto";
import "expo-sqlite/localStorage/install";
import { createClient } from "@supabase/supabase-js";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!url || !key) {
  console.warn("Supabase env vars are missing. Add them to .env before using authentication.");
}

export const supabase = createClient(
  url || "https://example.supabase.co",
  key || "missing-publishable-key",
  {
    auth: {
      storage: localStorage,
      autoRefreshToken: true,
      persistSession: true,
      // The client reads the tokens that come back from Google, so the player
      // who returns from the consent screen is signed in on the spot. The card
      // that sets a new password reads its own recovery link, so the client
      // stays off that one page: it is the only thing that may consume it.
      //
      // The answer has to be about this page load's own address: the library
      // treats a true here as "there is a session in the URL", and a page that
      // merely has a stored session would then be read as a callback with no
      // tokens in it. So it is true only when the address really carries an auth
      // answer. `code` is left out on purpose: the library's own PKCE branch
      // runs on it, and claiming it here would skip that exchange.
      detectSessionInUrl: (url, params) =>
        !url.pathname.startsWith("/change-password") &&
        Boolean(
          params.access_token ||
            params.error ||
            params.error_description ||
            params.error_code,
        )
    }
  }
);