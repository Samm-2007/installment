import { planReminders, dispatchSms } from "./sms";
let stopped = false;
process.on("SIGTERM", () => {
  stopped = true;
});
process.on("SIGINT", () => {
  stopped = true;
});
console.log(
  "Reminder worker started; real sending requires SMS env and enabled settings.",
);
while (!stopped) {
  try {
    await planReminders();
    await dispatchSms();
  } catch (e) {
    console.error(
      "Reminder worker:",
      e instanceof Error ? e.message : "failed",
    );
  }
  if (!stopped) await Bun.sleep(30000);
}
