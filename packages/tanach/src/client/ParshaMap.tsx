import type { ContentLang } from '@corpus/core/cache/lang';
import { ReadingMap } from '@corpus/ui/ReadingMap';
import type { JSX } from '@solidjs/web';
import { hebrewNumeral } from '../lib/hebrew';
import { layoutParshaColumn, type ParshaStudy } from '../lib/parsha';
import { proseText } from '../lib/prose';

export { PARSHA_KIND_LABEL } from '@corpus/ui/ReadingMap';
export interface ParshaMapProps {
  study: ParshaStudy;
  lang: ContentLang;
  selected: number | null;
  onSelect: (index: number) => void;
  onHover?: (index: number | null) => void;
  onOpenVerse: (chapter: number, verse: number) => void;
}
export function ParshaMap(props: ParshaMapProps): JSX.Element {
  return (
    <ReadingMap
      {...props}
      study={{
        ...props.study,
        landmarks: props.study.landmarks.map((landmark) => ({
          ...landmark,
          labelEn: proseText(
            landmark.labelEn,
            props.lang === 'he' ? 'en' : props.lang,
            props.study.terms ?? [],
          ),
        })),
        flow: props.study.flow.map((section) => ({
          ...section,
          titleEn: proseText(
            section.titleEn,
            props.lang === 'he' ? 'en' : props.lang,
            props.study.terms ?? [],
          ),
        })),
      }}
      height={430}
      formatDivision={hebrewNumeral}
      column={layoutParshaColumn(props.study.map?.units ?? [], {
        totalVerses: props.study.map?.totalVerses ?? 0,
        height: 430,
        minGap: 24,
      })}
    />
  );
}
