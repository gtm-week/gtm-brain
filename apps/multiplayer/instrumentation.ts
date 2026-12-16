export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.COMPANY_WORKER === '1') {
    const { getWorld } = await import('workflow/runtime');
    const world = await getWorld();
    await world.start?.();
    const { recover } = await import('./lib/dispatch');
    const g = globalThis as unknown as { m1Timer?: ReturnType<typeof setInterval> };
    if (!g.m1Timer) {
      let busy = false;
      g.m1Timer = setInterval(async () => {
        if (busy) return;
        busy = true;
        try {
          await recover();
        } catch {
          console.error('M1 recovery check failed');
        } finally {
          busy = false;
        }
      }, 2000);
      g.m1Timer.unref();
    }
  }
}
