export function createSystemClock() {
  return {
    now: () => Date.now(),
    day(at = Date.now()) {
      const now = new Date(at);
      const part = (value) => String(value).padStart(2, "0");
      return `${now.getFullYear()}-${part(now.getMonth() + 1)}-${part(now.getDate())}`;
    },
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
}
