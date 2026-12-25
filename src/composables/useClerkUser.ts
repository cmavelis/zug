import { ref, watch } from 'vue';
import { useClerk } from '@clerk/vue';

const clerkUsername = ref('');
// this composable runs in many components, but only needs one listener
let subscribedClerk: unknown = null;

// session is undefined while Clerk loads and null once signed out
const setUsername = (
  session: { user: { username: string | null } } | null | undefined,
) => {
  if (session === undefined) return;
  clerkUsername.value = session?.user.username ?? '';
};

export function useClerkUser() {
  const clerk = useClerk();

  watch(
    clerk,
    (newClerk) => {
      if (!newClerk || newClerk === subscribedClerk) return;
      subscribedClerk = newClerk;
      newClerk.addListener(({ session }) => setUsername(session));
      setUsername(newClerk.session);
    },
    { immediate: true },
  );

  // Clerk tokens expire after 60s, so get one per request rather than storing
  // it. Clerk caches the token and refreshes it when needed.
  const getClerkToken = async () =>
    (await clerk.value?.session?.getToken()) ?? null;

  return {
    clerkUsername,
    getClerkToken,
  };
}
