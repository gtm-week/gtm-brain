// Record the actual Playwright sessions. The fixed caption strip sits above
// the cropped viewport. No API responses, controls or evidence are substituted.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

export function recorder(dir) {
  let filming, active, frames, name;
  return {
    async start(p, label) {
      if (!process.env.GTMB_RECORD) return;
      active = true;
      if (label !== 'callback') frames = 0;
      name = label;
      const folder = join(dir, label === 'callback' ? 'handoff' : label);
      mkdirSync(folder, { recursive: true });
      filming = (async () => {
        while (active) {
          const start = Date.now();
          await p.screenshot({
            path: join(folder, String(++frames).padStart(4, '0') + '.png'),
            clip: { x: 244, y: 0, width: 1176, height: 972 },
          });
          await delay(Math.max(0, 200 - (Date.now() - start)));
        }
      })();
    },
    async caption(p, title, detail, focus) {
      if (!active) return;
      if (focus)
        await focus.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await p.evaluate(
        ([title, detail]) => {
          let strip = document.getElementById('gtmb-caption');
          if (!strip) {
            strip = document.createElement('div');
            strip.id = 'gtmb-caption';
            strip.setAttribute('aria-hidden', 'true');
            strip.style.cssText =
              'all:initial;position:fixed;left:244px;top:0;width:1176px;height:65px;box-sizing:border-box;padding:9px 23px;background:#102e36;color:white;z-index:2147483647;pointer-events:none;font:600 21px/24px Inter,Arial,sans-serif';
            document.body.append(strip);
          }
          strip.textContent = title;
          const line = document.createElement('div');
          line.style.cssText = 'font:400 17px/21px Inter,Arial,sans-serif;color:#c1ede4';
          line.textContent = detail;
          strip.append(line);
        },
        [title, detail],
      );
      const begin = frames;
      while (frames < begin + 15) await Promise.race([filming, delay(100)]);
      await p.evaluate(() => document.getElementById('gtmb-caption')?.remove());
    },
    async finish(p) {
      if (!active) return;
      active = false;
      await filming;
      await p.evaluate(() => document.getElementById('gtmb-caption')?.remove());
      if (name === 'handoff') return; // resume after the private snooze and correction
      if (name === 'callback') name = 'handoff';
      execFileSync('ffmpeg', [
        '-v',
        'error',
        '-y',
        '-threads',
        '2',
        '-filter_complex_threads',
        '1',
        '-framerate',
        '5',
        '-i',
        join(dir, name, '%04d.png'),
        '-filter_complex',
        'split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[pal];[b][pal]paletteuse=dither=none:diff_mode=rectangle',
        '-loop',
        '0',
        join(dir, name + '.gif'),
      ]);
      console.log('Recorded', name, frames, 'frames in', dir);
    },
  };
}
