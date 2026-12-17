// No private Learn snapshot is needed to exercise the UI or Worker in CI.
export const guide = {
  as_of:'2026-01-08T00:00:00Z', basis:'Synthetic example', kinds:{example:'Example outcome'},
  cards:Array.from({length:14},(_,i)=>({
    name:'Example bot '+(i+1), status:'example', kind:'example', what:'Compares two observations.',
    cap:'Example limit', why_sized:'Small sample', first_day:'2026-01-01', last_day:'2026-01-07',
    outcomes:10, won:6, lost:4, net:2, worst_day:-1, days:7, days_up:4
  }))
};
