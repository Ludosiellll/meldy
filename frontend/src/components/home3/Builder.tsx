/**
 * «Конструктор тестов»: a small studio to touch (its own file, fetched when the section comes near), and the way into the
 * real one.
 */
import { useEffect, useRef, useState } from 'react';
import { lazyPart, useLazyPart } from '../../lib/lazyPart';
import { BUILDER_SECTION, CTA, SAMPLE_TEST_URL, bind } from './copy3';

/** «Собрать свой тест»: a teacher's account, then straight into the quick test (Register keeps ?role=, goes to ?next=). */
export const BUILD_URL = '/register?role=teacher&next=/tests/quick';

const studioPart = lazyPart(() => import('./MiniStudio').then((module) => module.default));

export default function Builder() {
  const slot = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = slot.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return undefined;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setNear(true);
        observer.disconnect();
      }
    }, { rootMargin: '900px 0px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (near) void studioPart.load().catch(() => undefined);
  }, [near]);
  const MiniStudio = useLazyPart(studioPart, near);
  return (
    <section id="builder" className="p3-builder" aria-labelledby="builder-h">
      <div className="p3-builder-head">
        <div>
          <h2 id="builder-h" className="p3-h2">
            {BUILDER_SECTION.title}
          </h2>
          <p>{bind(BUILDER_SECTION.text)}</p>
        </div>
        <div className="p3-builder-acts">
          {/* The quick test after sign-up (the UX audit 21.10: the landing showed the builder, with no way into it). */}
          <a className="h3-btn p3-btn-ink" href={BUILD_URL}>
            {CTA.build}
          </a>
          <a className="h3-link" href={SAMPLE_TEST_URL}>
            {CTA.test}
          </a>
        </div>
      </div>
      <div ref={slot} className="p3-studio-slot">
        {MiniStudio ? <MiniStudio /> : <div className="p3-studio-wait" aria-hidden="true" />}
      </div>
    </section>
  );
}
