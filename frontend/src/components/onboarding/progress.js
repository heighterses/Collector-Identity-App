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

// First artwork upload is mandatory before accessing Home.
// Users who already have at least one artwork and no in-progress onboarding
// entry go straight to Home.
export const needsOnboarding = (user, artworks = []) => (
  Boolean(user)
  && (!user.user_role || artworks.length === 0 || readProgress(user.id) !== null)
);
