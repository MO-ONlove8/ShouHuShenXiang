// PROTOTYPE - NOT FOR PRODUCTION
// M1 daily items. Original inline marks, with the surrounding control supplying the name.
const marks = {
  A01: ['#E89B6B', 'M11 3h14v22l-7 7-7-7Z', 'M18 7l2 4 5 .5-4 3 .8 5L18 17l-4 2.5.8-5-4-3 5-.5Z M15 23h6m-3 0v4'],
  A02: ['#E9945D', 'M18 2l4 8 9-3-3 9 6 5-8 2-1 9-7-6-7 6-1-9-8-2 6-5-3-9 9 3Z', 'M19 9l-7 11h5l-1 6 8-11h-6Z'],
  A03: ['#EFBC72', 'M7 28v-23l21 5-4 5 4 6-21-4Z', 'M17 5v6m-4 3h8m-4 0v4 M20 27h13m-6-6v12', '<circle cx="26.5" cy="27" r="4.7" fill="none"/>'],
  A04: ['#C290CF', 'M6 20V8l6 6 6-10 6 10 6-6v12L18 32Z', 'M10 21h16M18 12l3 4-3 3-3-3Z M14 24l4 4 4-4'],
  A05: ['#7CBEB4', 'M9 7h18c0 6-3 8-7 11 4 3 7 5 7 11H9c0-6 3-8 7-11-4-3-7-5-7-11Z', 'M7 4h22M7 32h22M13 12h10l-5 4Z M18 21v1m-5 5 5-3 5 3'],
  A06: ['#8FC3A5', 'M12 4l13 3 3 9-7 16-14-6 1-16Z', 'M12 17h11m-9 4h7m-6 4h4 M18 3l1 7', '<circle cx="18.5" cy="11" r="2"/>'],
  A07: ['#C7A4DD', 'M5 6h26v12L18 31 5 18Z', 'M11 12l7 6 7-6m-14 6 7 6 7-6'],
  A08: ['#E8C067', 'M7 8h22v19H7Z', 'M2 5h6v25H2ZM28 5h6v25h-6Z M20 10l-8 9h6l-2 6 8-10h-6Z'],
  P01: ['#E68C73', 'M4 14l8-9h12l8 9-14 17Z', 'M4 14h28m-20-9 6 9 6-9m-12 9 6 17 6-17'],
  P02: ['#8AC9B6', 'M9 27c-2-10 5-23 22-24l-1 8-6 3h5l-5 8-7 1 3 2-11 2Z', 'M4 32l20-21M13 23l1-8m4 3 6-1'],
  P03: ['#90BCE5', 'M11 22V9l7-7 7 7v13l-7 10Z', 'M11 9h14M18 9v23M11 17l-7-3 2 11 12 7 12-7 2-11-7 3'],
  P04: ['#F2C464', 'M5 18a13 13 0 1 0 26 0 13 13 0 1 0-26 0Z', 'M18 9v9l6 3 M14 2h8 M9 18h1m16 0h1m-9 8v1'],
  P05: ['#E4B15F', 'M13 11 9 4l9 2 9-2-4 7c4 3 10 9 8 15-3 8-23 8-26 0-2-6 4-12 8-15Z', 'M11 11h14l5 4m-7-4 2 6 M18 16l5 6-5 5-5-5Z'],
  P06: ['#899FCB', 'M6 5h24v26H6Z', 'M6 9h24M6 27h24M12 18h12m-6-6v12 M10 4v3m16-3v3'],
  P07: ['#F3C16A', 'M18 3l5 3 6 1 1 6 3 5-3 5-1 6-6 1-5 3-5-3-6-1-1-6-3-5 3-5 1-6 6-1Z', 'M18 11l7 7-7 7-7-7Z', '<circle cx="18" cy="18" r="10" fill="none"/>'],
  P08: ['#A5A0DD', 'M9 20l4-9h10l4 9-9 10Z', 'M9 20h18M18 11v19 M6 9q-5 9 0 16m24-16q5 9 0 16'],
  P09: ['#89C2B5', 'M18 3Q12 8 5 8v9q0 9 13 16 13-7 13-16V8Q24 8 18 3Z', 'M18 10v14 M11 17h14'],
  P10: ['#95B678', 'M8 5q9-3 21 2v15q-8-6-21-2Z', 'M8 4v26M4 31h9m-1-18q5-6 12 0m-8 13q3-2 6 0t7 0m-10 5h11'],
  P11: ['#85BFD9', 'M4 32 21 8l7-3-1 7Z', 'M22 9l4 4m-2-7 3 3 M8 11l4 3m-8 3 5 2m12 5 4 4m0-9 6 2'],
  P12: ['#D38D84', 'M7 4h22v27l-11-4-11 4Z', 'M18 8v13m-6-7h12M10 23 26 7']
};

export function itemIcon(id) {
  const [color, body, detail, extra = ''] = marks[id] ?? marks.P01;
  return `<svg class="daily-icon" viewBox="0 0 36 36" aria-hidden="true" focusable="false" fill="none" stroke="#324337" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round">
    <path fill="${color}" d="${body}"/><path d="${detail}" fill="#FFF4CE"/>${extra}
  </svg>`;
}
