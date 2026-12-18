import type { JSX } from '@solidjs/web';
import { Button } from '@corpus/ui/Button';
import { LangToggle } from '@corpus/ui/LangToggle';

import { setLang, t, UI_LANGS, uiLang } from './i18n';

export function TopBar(props: { helpHref?: string }): JSX.Element {
  return (
    <div class="ui-page-tools">
      <Button
        title={t('tutorial.help.title')}
        onClick={() => {
          window.location.assign(props.helpHref ?? '#tutorial');
        }}
      >
        {t('tutorial.help')}
      </Button>
      <LangToggle lang={uiLang()} languages={UI_LANGS} onChange={setLang} />
    </div>
  );
}
