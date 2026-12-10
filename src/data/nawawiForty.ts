export type ThematicVolumeNumber = 1 | 2 | 3 | 4;

export interface NawawiVolumeMeta {
  volume: ThematicVolumeNumber;
  title: string;
  subtitle: string;
  rangeLabel: string;
}

export interface NawawiHadithEntry {
  id: string;
  order: number;
  title: string;
  narrator: string;
  isAvailableNow: boolean;
  volume: ThematicVolumeNumber;
  volumeTitle: string;
}

export const NAWAWI_THEMATIC_VOLUMES: NawawiVolumeMeta[] = [
  {
    volume: 1,
    title: 'المجلد الأول · أصول الدين والعبادات',
    subtitle: 'الأحاديث ١–١٠',
    rangeLabel: '١–١٠',
  },
  {
    volume: 2,
    title: 'المجلد الثاني · الأخلاق وتزكية النفس',
    subtitle: 'الأحاديث ١١–٢٠',
    rangeLabel: '١١–٢٠',
  },
  {
    volume: 3,
    title: 'المجلد الثالث · الطاعات وحدود الشريعة',
    subtitle: 'الأحاديث ٢١–٣٠',
    rangeLabel: '٢١–٣٠',
  },
  {
    volume: 4,
    title: 'المجلد الرابع · الزهد والمعاملات والرجاء',
    subtitle: 'الأحاديث ٣١–٤٠',
    rangeLabel: '٣١–٤٠',
  },
];

const RAW_NAWAWI_ENTRIES: Omit<NawawiHadithEntry, 'volume' | 'volumeTitle'>[] = [
  {
    id: 'nawawi-1',
    order: 1,
    title: 'إنما الأعمال بالنيات',
    narrator: 'عمر بن الخطاب رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-2',
    order: 2,
    title: 'حديث جبريل عليه السلام',
    narrator: 'عمر بن الخطاب رضي الله عنه',
    isAvailableNow: true,
  },
  {
    id: 'nawawi-3',
    order: 3,
    title: 'بني الإسلام على خمس',
    narrator: 'عبد الله بن عمر رضي الله عنهما',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-4',
    order: 4,
    title: 'مراحل خلق الإنسان',
    narrator: 'عبد الله بن مسعود رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-5',
    order: 5,
    title: 'إبطال البدع',
    narrator: 'عائشة أم المؤمنين رضي الله عنها',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-6',
    order: 6,
    title: 'الحلال بيّن والحرام بيّن',
    narrator: 'النعمان بن بشير رضي الله عنهما',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-7',
    order: 7,
    title: 'الدين النصيحة',
    narrator: 'تميم الداري رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-8',
    order: 8,
    title: 'حرمة دم المسلم وماله',
    narrator: 'عبد الله بن عمر رضي الله عنهما',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-9',
    order: 9,
    title: 'الميسور لا يسقط بالمعسور',
    narrator: 'أبو هريرة رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-10',
    order: 10,
    title: 'إن الله طيب لا يقبل إلا طيباً',
    narrator: 'أبو هريرة رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-11',
    order: 11,
    title: 'دع ما يريبك إلى ما لا يريبك',
    narrator: 'الحسن بن علي رضي الله عنهما',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-12',
    order: 12,
    title: 'من حسن إسلام المرء',
    narrator: 'أبو هريرة رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-13',
    order: 13,
    title: 'لا يؤمن أحدكم حتى يحب لأخيه',
    narrator: 'أنس بن مالك رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-14',
    order: 14,
    title: 'لا يحل دم امرئ مسلم',
    narrator: 'عبد الله بن مسعود رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-15',
    order: 15,
    title: 'الكلمة الطيبة وإكرام الضيف',
    narrator: 'أبو هريرة رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-16',
    order: 16,
    title: 'لا تغضب',
    narrator: 'أبو هريرة رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-17',
    order: 17,
    title: 'الإحسان في كل شيء',
    narrator: 'شداد بن أوس رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-18',
    order: 18,
    title: 'اتق الله حيثما كنت',
    narrator: 'أبو ذر ومعاذ رضي الله عنهما',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-19',
    order: 19,
    title: 'احفظ الله يحفظك',
    narrator: 'عبد الله بن عباس رضي الله عنهما',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-20',
    order: 20,
    title: 'الحياء من الإيمان',
    narrator: 'أبو مسعود الأنصاري رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-21',
    order: 21,
    title: 'قل آمنت بالله ثم استقم',
    narrator: 'سفيان بن عبد الله رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-22',
    order: 22,
    title: 'أدّ الفرائض واجتنب المحارم',
    narrator: 'جابر بن عبد الله رضي الله عنهما',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-23',
    order: 23,
    title: 'الطهور شطر الإيمان',
    narrator: 'أبو مالك الأشعري رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-24',
    order: 24,
    title: 'إني حرمت الظلم على نفسي',
    narrator: 'أبو ذر الغفاري رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-25',
    order: 25,
    title: 'في كل بضع صدقة',
    narrator: 'أبو ذر الغفاري رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-26',
    order: 26,
    title: 'كل سلامى من الناس عليه صدقة',
    narrator: 'أبو هريرة رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-27',
    order: 27,
    title: 'البر حسن الخلق',
    narrator: 'النواس بن سمعان ووابصة رضي الله عنهما',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-28',
    order: 28,
    title: 'عليكم بسنتي وسنة الخلفاء',
    narrator: 'العرباض بن سارية رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-29',
    order: 29,
    title: 'أبواب الخير ورأس الأمر',
    narrator: 'معاذ بن جبل رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-30',
    order: 30,
    title: 'حدود الله وفرائضه',
    narrator: 'أبو ثعلبة الخشني رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-31',
    order: 31,
    title: 'ازهد في الدنيا يحبك الله',
    narrator: 'سهل بن سعد الساعدي رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-32',
    order: 32,
    title: 'لا ضرر ولا ضرار',
    narrator: 'أبو سعيد الخدري رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-33',
    order: 33,
    title: 'البينة على المدعي',
    narrator: 'عبد الله بن عباس رضي الله عنهما',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-34',
    order: 34,
    title: 'تغيير المنكر باليد واللسان',
    narrator: 'أبو سعيد الخدري رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-35',
    order: 35,
    title: 'لا تحاسدوا ولا تباغضوا',
    narrator: 'أبو هريرة رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-36',
    order: 36,
    title: 'من نفّس عن مؤمن كربة',
    narrator: 'أبو هريرة رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-37',
    order: 37,
    title: 'مضاعفة الحسنات والسيئات',
    narrator: 'عبد الله بن عباس رضي الله عنهما',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-38',
    order: 38,
    title: 'من عادى لي ولياً',
    narrator: 'أبو هريرة رضي الله عنه',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-39',
    order: 39,
    title: 'تجاوز الله عن الخطأ والنسيان',
    narrator: 'عبد الله بن عباس رضي الله عنهما',
    isAvailableNow: false,
  },
  {
    id: 'nawawi-40',
    order: 40,
    title: 'كن في الدنيا كأنك غريب',
    narrator: 'عبد الله بن عمر رضي الله عنهما',
    isAvailableNow: false,
  },
];

export const NAWAWI_FORTY_HADITHS: NawawiHadithEntry[] = RAW_NAWAWI_ENTRIES.map((entry) => {
  const volumeNum = Math.min(4, Math.max(1, Math.ceil(entry.order / 10))) as ThematicVolumeNumber;
  const volMeta = NAWAWI_THEMATIC_VOLUMES[volumeNum - 1];
  return {
    ...entry,
    volume: volumeNum,
    volumeTitle: volMeta.title,
  };
});

export interface NawawiThematicVolumeGroup extends NawawiVolumeMeta {
  hadiths: NawawiHadithEntry[];
}

export function getNawawiThematicVolumes(): NawawiThematicVolumeGroup[] {
  return NAWAWI_THEMATIC_VOLUMES.map((meta) => ({
    ...meta,
    hadiths: NAWAWI_FORTY_HADITHS.filter((h) => h.volume === meta.volume),
  }));
}
