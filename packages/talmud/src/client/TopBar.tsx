import { Button } from '@corpus/ui/Button';
import { LangToggle } from '@corpus/ui/LangToggle';
import type { JSX } from '@solidjs/web';

import { pageHref } from '../lib/routes';
import { setLang, t, UI_LANGS, uiLang } from './i18n';
import { goTo } from './navigate';

/** `helpHref` is for a host outside this app (the Tanach reader opens the
 *  Talmud tour on its own site); in this app Help opens /tutorial. */
export function TopBar(props: { helpHref?: string }): JSX.Element {
  return (
    <div class="ui-page-tools">
      <Button
        title={t('tutorial.help.title')}
        onClick={() => {
          if (props.helpHref) window.location.assign(props.helpHref);
          else goTo(pageHref('tutorial'));
        }}
      >
        {t('tutorial.help')}
      </Button>
      <LangToggle lang={uiLang()} languages={UI_LANGS} onChange={setLang} />
    </div>
  );
}
