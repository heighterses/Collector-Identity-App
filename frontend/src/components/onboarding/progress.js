// Where a user is in onboarding, kept per user in this browser. A stored entry
// means onboarding is under way, even after their role has been saved.
const key = (userId) => `oscill_onboarding_${userId}`;

export const readProgress = (userId) => {
  try {
    return JSON.parse(localStorage.getItem(key(userId)));
  } catch {
    return null;
  }
};

export const saveProgress = (userId, progress) => localStorage.setItem(key(userId), JSON.stringify(progress));

export const clearProgress = (userId) => localStorage.removeItem(key(userId));

// New accounts have no role, or have not finished onboarding with a first
// artwork. Accounts that already completed onboarding or uploaded artwork are
// never sent back through onboarding unless they were part-way through it.
export const needsOnboarding = (user, artworks = []) =>
  Boolean(user) && (
    !user.user_role
    || readProgress(user.id) !== null
    || (!user.onboarding_completed && artworks.length === 0)
  );
