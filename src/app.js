// DOM-only static viewer controller for Open Freelancer & Schedule C Write-Off Guide (data-atlas).
import { watchActivity } from './activity.js';

const statusEl = document.getElementById('live-status');
const liveListEl = document.getElementById('live-constructions');

const activity = watchActivity({
  onUpdate({ live }) {
    if (statusEl) {
      statusEl.textContent = live.size > 0
        ? `Live · ${live.size} active construction${live.size === 1 ? '' : 's'} now`
        : 'Live · connected to desk';
    }
    if (liveListEl) {
      liveListEl.replaceChildren();
      for (const [id, row] of live.entries()) {
        const li = document.createElement('li');
        li.textContent = `${id.toUpperCase()} — ${row.state}${row.handle ? ' by ' + row.handle : ''}`;
        liveListEl.appendChild(li);
      }
    }
  },
  onOffline() {
    if (statusEl) statusEl.textContent = 'Live feed unavailable offline';
  },
});
activity.setLive(true);
