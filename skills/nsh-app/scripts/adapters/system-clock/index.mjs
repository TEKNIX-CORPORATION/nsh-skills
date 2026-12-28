export function createSystemClock() {
  return {
    now: () => Date.now(),
    day() {
      const now = new Date();
      const part = (value) => String(value).padStart(2, "0");
      return `${now.getFullYear()}-${part(now.getMonth() + 1)}-${part(now.getDate())}`;
    },
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
}
