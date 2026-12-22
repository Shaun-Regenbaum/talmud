/**
 * Benchmark corpus manifest:
 * - 20 shiurim provided via Sofer.AI (10 Gemara dafim, 5 Mishnah / Chumash+Rashi,
 *   5 topical halacha / derasha talks for Sefaria search-first discovery).
 * - Plus the existing demo.talmud.dev baseline (Rabbi Shmuel Silber, Berakhot 33a).
 *
 * Audio files and downloaded transcripts live outside git under ~/data/follow-along/.
 */

export type CorpusBucket = 'gemara-daf' | 'structured-text' | 'topical-search';

export interface BenchmarkShiur {
  slug: string;
  title: string;
  bucket: CorpusBucket;
  soferId?: string;
  audioUrl: string;
  /** Known Sefaria refs when testing given-source mode. Empty for search-first items. */
  knownRefs: string[];
  /** Include Rashi commentary alongside main text when loading knownRefs. */
  includeRashi?: boolean;
  /** Include Tosafot commentary alongside main text when loading Gemara refs. */
  includeTosafot?: boolean;
  /** Include Bartenura commentary alongside Mishnah text. */
  includeBartenura?: boolean;
  /** Trim off opening sponsors/intros/announcements so playback starts on the actual shiur. */
  clipStartSec?: number;
  speaker?: string;
  notes?: string;
}

export const BENCHMARK_CORPUS: readonly BenchmarkShiur[] = [
  // --- Bucket 1: Gemara Daf (10 Sofer.AI shiurim + Berakhot 33a baseline) ---
  {
    slug: 'berakhot-33a-silber',
    title: 'Amud Yomi: Berachos 33a-part1 (Rabbi Shmuel Silber)',
    bucket: 'gemara-daf',
    audioUrl: 'https://media.rabbisilber.com/audio/16235.mp3',
    knownRefs: ['Berakhot 32b', 'Berakhot 33a', 'Berakhot 33b'],
    includeRashi: true,
    speaker: 'Rabbi Shmuel Silber',
    notes: 'Existing demo.talmud.dev baseline (17m07s, 279 clauses).',
  },
  {
    slug: 'bava-batra-174-daf-hachaim',
    title: 'Bava Basra 174 - Daf Hachaim',
    bucket: 'gemara-daf',
    soferId: 'dcd2da86-28bf-4dab-adad-b98354522844',
    audioUrl: 'https://media.ou.org/torah/3996/57543/57543.mp3',
    knownRefs: ['Bava Batra 173b', 'Bava Batra 174a', 'Bava Batra 174b'],
    includeRashi: true,
  },
  {
    slug: 'berakhot-2-ou',
    title: 'Berachos 2',
    bucket: 'gemara-daf',
    soferId: '99f4ab23-80f6-46b0-8726-4c38de2e163b',
    audioUrl: 'https://media.ou.org/torah/2925/12256/12256.mp3',
    knownRefs: ['Berakhot 2a', 'Berakhot 2b'],
    includeRashi: true,
    includeTosafot: true,
    clipStartSec: 915,
    notes: 'Trimmed 15:15 Siyum HaShas intro so tracking starts on the Mishnah and Gemara.',
  },
  {
    slug: 'chagigah-16b-lakewood',
    title: 'Chagigah 16b - Lakewood Daf Yomi excerpt',
    bucket: 'gemara-daf',
    soferId: '9aa1821a-d026-4f38-8639-b548565b16e2',
    audioUrl:
      'https://lakewoodafyomi.appspot.com/m4/CAIQ0LiUVhogYMpouF7l4wXzjgfLImDEDVSuDi4BcIpuzbWPvya5F5siIOHLI-htXrQYm1k5em807CiCgAC1RdByYmxBKIVygiCjKh9hdWQvby9DaGFnaWdhaCAxNmJfNjQyMDY5MTQubXAz/Chagigah%2016b_64206914.mp3',
    knownRefs: ['Chagigah 15b', 'Chagigah 16a', 'Chagigah 16b'],
    includeRashi: true,
  },
  {
    slug: 'kiddushin-11-levin',
    title: 'Daf Yomi - Kidushin 11',
    bucket: 'gemara-daf',
    soferId: '0fd35cac-f06b-4ca1-a76f-b92d6b779306',
    audioUrl:
      'https://download.yutorah.org/2016/4909/854186/Rabbi%20Yoni%20Levin%20-%20Daf%20Yomi%20-%20Kidushin%2011.mp3?v=1693173',
    knownRefs: ['Kiddushin 10b', 'Kiddushin 11a', 'Kiddushin 11b'],
    includeRashi: true,
    speaker: 'Rabbi Yoni Levin',
    notes: 'Paired with kiddushin-11-wolf (two speakers on the same daf).',
  },
  {
    slug: 'kiddushin-4b-lebowitz',
    title: 'Kiddushin 4b - DRS Bekius',
    bucket: 'gemara-daf',
    soferId: 'dc1b4b09-967c-4fde-8ab5-95183344b752',
    audioUrl:
      'https://download.yutorah.org/2015/1109/841922/Rabbi%20Aryeh%20Lebowitz%20-%20DRS%20Bekius%20-%20Kidushin%20Daf%204b.mp3?v=830233',
    knownRefs: ['Kiddushin 4a', 'Kiddushin 4b', 'Kiddushin 5a'],
    includeRashi: true,
    speaker: 'Rabbi Aryeh Lebowitz',
  },
  {
    slug: 'kiddushin-11-wolf',
    title: 'Kiddushin Daf 11',
    bucket: 'gemara-daf',
    soferId: '4daa2485-373a-4224-8411-0bc44c11df1d',
    audioUrl:
      'https://download.yutorah.org/2016/14945/854181/Rabbi%20Simon%20Wolf%20-%20Kiddushin%20Daf%2011.mp3?v=3307537',
    knownRefs: ['Kiddushin 10b', 'Kiddushin 11a', 'Kiddushin 11b'],
    includeRashi: true,
    speaker: 'Rabbi Simon Wolf',
    notes: 'Paired with kiddushin-11-levin (two speakers on the same daf).',
  },
  {
    slug: 'makkot-2-daf-hachaim',
    title: 'Makos 2 - Daf Hachaim',
    bucket: 'gemara-daf',
    soferId: '77fc62b7-2861-4bb4-8b35-2375ecf6d5e0',
    audioUrl: 'https://media.ou.org/torah/3996/58105/58105.mp3',
    knownRefs: ['Makkot 2a', 'Makkot 2b'],
    includeRashi: true,
    includeTosafot: true,
  },
  {
    slug: 'pesachim-10-ou',
    title: 'Pesachim 10',
    bucket: 'gemara-daf',
    soferId: '82b46299-bc66-4b7c-b149-023675dff90b',
    audioUrl: 'https://media.ou.org/torah/2925/11932/11932.mp3',
    knownRefs: ['Pesachim 9b', 'Pesachim 10a', 'Pesachim 10b'],
    includeRashi: true,
    includeTosafot: true,
    clipStartSec: 52,
    notes: 'Trimmed 0:52 overview so playback opens on Pesachim 9b.',
  },
  {
    slug: 'shabbat-2-ou',
    title: 'Shabbos 2',
    bucket: 'gemara-daf',
    soferId: '7d81bd3a-2497-4538-8780-f439a0340c77',
    audioUrl: 'https://media.ou.org/torah/2925/12201/12201.mp3',
    knownRefs: ['Shabbat 2a', 'Shabbat 2b'],
    includeRashi: true,
    includeTosafot: true,
    clipStartSec: 910,
    notes: 'Trimmed 15:10 Seder Moed intro so playback opens on Yetziot HaShabbat.',
  },
  {
    slug: 'yoma-76-shas-illuminated',
    title: 'Yoma 76 - Shas Illuminated',
    bucket: 'gemara-daf',
    soferId: '6da2c5b7-3920-4adb-bf1e-77cff6f47251',
    audioUrl: 'https://media.ou.org/torah/2933/12409/12409.mp3',
    knownRefs: ['Yoma 75b', 'Yoma 76a', 'Yoma 76b'],
    includeRashi: true,
    includeTosafot: true,
    clipStartSec: 13,
    notes: 'Trimmed 0:13 sponsor dedication.',
  },

  // --- Bucket 2: Mishnah & Chumash + Rashi (5 Sofer.AI shiurim) ---
  {
    slug: 'pirkei-avot-1-6-7',
    title: 'Avos 1:6-7',
    bucket: 'structured-text',
    soferId: 'b8f3f1cb-7c7e-41ac-9e28-ecc8f598f455',
    audioUrl: 'https://media.ou.org/torah/2923/11445/11445.mp3',
    knownRefs: ['Pirkei Avot 1:6-7'],
  },
  {
    slug: 'mishnah-bikkurim-1-1-2',
    title: 'Bikkurim 1:1-2',
    bucket: 'structured-text',
    soferId: '365b34f6-23a8-4603-a6cc-b8aef3940489',
    audioUrl: 'https://media.ou.org/torah/2923/13563/13563.mp3',
    knownRefs: ['Mishnah Bikkurim 1:1-2'],
    clipStartSec: 158,
    notes: 'Trimmed 2:38 OU intro so playback opens right on Mishnah 1.',
  },
  {
    slug: 'mishnah-berakhot-1-1-2',
    title: 'Brachos 1:1-2',
    bucket: 'structured-text',
    soferId: '9f51de28-76d4-4218-b739-ac8c4429a314',
    audioUrl: 'https://media.ou.org/torah/2923/13827/13827.mp3',
    knownRefs: ['Mishnah Berakhot 1:1-2'],
    includeBartenura: true,
    clipStartSec: 51,
    notes: 'Trimmed 0:51 OU welcome and included Bartenura commentary.',
  },
  {
    slug: 'mishnah-kiddushin-1-6-7',
    title: 'Kiddushin 1:6-7',
    bucket: 'structured-text',
    soferId: 'cd601f47-fd3d-4e04-8245-60cfbe24665b',
    audioUrl: 'https://media.ou.org/torah/2923/12935/12935.mp3',
    knownRefs: ['Mishnah Kiddushin 1:6-7'],
  },
  {
    slug: 'chumash-rashi-shemini-chamishi',
    title: 'Chumash Rashi by Rabbi Shaul Aryeh Rosenberg - Shemini - Chamishi',
    bucket: 'structured-text',
    soferId: '57937034-1290-4a01-bcea-6fa3f4b21a2a',
    audioUrl: 'https://media.ou.org/torah/4147/119454/119454.mp3',
    knownRefs: ['Leviticus 10:16-20'],
    includeRashi: true,
    speaker: 'Rabbi Shaul Aryeh Rosenberg',
  },

  // --- Bucket 3: Topical Halacha & Derasha (5 Sofer.AI shiurim, search-first mode) ---
  {
    slug: 'coming-late-to-shul-schachter',
    title: 'Dvar Halacha - Coming Late to Shul',
    bucket: 'topical-search',
    soferId: 'f447aae7-97f9-4518-9cb2-abb429b4fa30',
    audioUrl:
      'https://download.yutorah.org/2026/210249/1184786/Rabbi%20Hershel%20Schachter%20-%20Dvar%20Halacha%20-%20Coming%20Late%20to%20Shul.mp3?v=246697',
    knownRefs: [],
    speaker: 'Rabbi Hershel Schachter',
  },
  {
    slug: 'four-cornerstones-chanukah-taragin',
    title:
      'Four Cornerstones of Chanukah: Breaking Your "Routine" (Sefat Emet); Beginning a Project With Energy (Pnei Yehoshua); Defending Humanity From Four Moral Perils (Maharal); Appreciating Flawed Jewish Sovereignty (Rav Amital)',
    bucket: 'topical-search',
    soferId: '4715cd25-1220-4a5a-8b8d-7a8c716b94cc',
    audioUrl:
      'https://download.yutorah.org/2024/4505/1119927/Rabbi%20Moshe%20Taragin%20-%20Four%20Cornerstones%20of%20Chanukah%20Breaking%20Your%20Routine%20%28Sefat%20Emet%29%3B%20Beginning%20a%20Project%20With%20Energy%20%28Pnei%20Yehoshua%29%3B%20Defending%20Hum.mp3?v=928810',
    knownRefs: [],
    clipStartSec: 148,
    speaker: 'Rabbi Moshe Taragin',
    notes: 'Trimmed 2:28 personal announcements so shiur starts at Cornerstone #1.',
  },
  {
    slug: 'tzedaka-and-challa-schreiber',
    title: 'Quick Halacha: Tzedaka and Challa',
    bucket: 'topical-search',
    soferId: 'f3d128c9-961b-4734-bafa-0df0e616120f',
    audioUrl:
      'https://download.yutorah.org/2025/10882/1159833/Rabbi%20Dani%20Schreiber%20-%20Quick%20Halacha%20Tzedaka%20and%20Challa.mp3?v=283063',
    knownRefs: [],
    speaker: 'Rabbi Dani Schreiber',
  },
  {
    slug: 'firing-employees-lebowitz',
    title: 'Ten Minute Halacha - Firing Employees',
    bucket: 'topical-search',
    soferId: '1a48e517-642d-4c31-ba58-4d9a7f2265e0',
    audioUrl:
      'https://download.yutorah.org/2022/1109/1024852/Rabbi%20Aryeh%20Lebowitz%20-%20Ten%20Minute%20Halacha%20-%20Firing%20Employees.mp3?v=626797',
    knownRefs: [],
    clipStartSec: 45,
    speaker: 'Rabbi Aryeh Lebowitz',
    notes: 'Trimmed 0:45 mic check and opening anecdote.',
  },
  {
    slug: 'vayeira-derasha-lebowitz',
    title: 'Vayeira Derasha - Giving is Receiving',
    bucket: 'topical-search',
    soferId: 'bbaf4ad3-6616-4afc-a596-b7d15d160c4c',
    audioUrl:
      'https://download.yutorah.org/2008/1109/728804/Rabbi%20Aryeh%20Lebowitz%20-%20Vayeira%20Derasha%20-%20Giving%20is%20Receiving.mp3?v=722953',
    knownRefs: [],
    speaker: 'Rabbi Aryeh Lebowitz',
  },
];

export function findBenchmarkShiur(slugOrId: string): BenchmarkShiur | undefined {
  return BENCHMARK_CORPUS.find((s) => s.slug === slugOrId || s.soferId === slugOrId);
}
