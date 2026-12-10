/* Shared progressive enhancements for every course presentation. */
(() => {
  const slides = [...document.querySelectorAll('.slide')];
  const pager = document.getElementById('pager');
  const previous = document.getElementById('prev');
  const next = document.getElementById('next');

  if (!slides.length || !pager || !previous || !next) return;

  document.documentElement.classList.add('presentation-enhanced');
  pager.setAttribute('role', 'status');
  pager.setAttribute('aria-live', 'polite');
  pager.setAttribute('aria-atomic', 'true');
  previous.type = 'button';
  next.type = 'button';
  previous.setAttribute('aria-label', '上一页');
  next.setAttribute('aria-label', '下一页');

  slides.forEach((slide, index) => {
    slide.setAttribute('role', 'group');
    slide.setAttribute('aria-roledescription', '幻灯片');
    slide.setAttribute('aria-label', `第 ${index + 1} 页，共 ${slides.length} 页`);
  });

  const updateAccessibility = () => {
    const activeIndex = slides.findIndex(slide => slide.classList.contains('active'));
    slides.forEach((slide, index) => slide.setAttribute('aria-hidden', String(index !== activeIndex)));
    previous.disabled = activeIndex <= 0;
    next.disabled = activeIndex >= slides.length - 1;
  };
  new MutationObserver(updateAccessibility).observe(document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ['class']
  });
  updateAccessibility();

  /* ------------------------------------------------------------------
     逐条出现：一页里的要点按点击/按键一条一条显示，讲完再进下一页。
     封面与尾页保持整页出现；只有一条内容的页不拆分。
     ------------------------------------------------------------------ */
  const HEADER = '.kicker, h1, h2, h3, .week, .rule, .sub';

  const fragments = new Map();
  const revealed = new Map();

  slides.forEach(slide => {
    if (slide.classList.contains('cover') || slide.classList.contains('end')) return;
    const items = [];
    [...slide.children].forEach(child => {
      if (child.matches(HEADER)) return;
      if (child.matches('.toc, .grid, ul.points, ol.points')) {
        items.push(...child.children);
        return;
      }
      items.push(child);
    });
    if (items.length < 2) return;
    const steps = items.filter(item => !item.closest('[data-no-frag]'));
    if (steps.length < 2) return;
    steps.forEach(item => item.classList.add('frag'));
    fragments.set(slide, steps);
    revealed.set(slide, 0);
  });

  const paint = (slide, count) => {
    const items = fragments.get(slide);
    if (!items) return;
    const total = items.length;
    const shown = Math.max(0, Math.min(total, count));
    const previous = revealed.get(slide) ?? 0;
    // 只有「新揭示一条」时才点亮当前条；整页呈现或收回时不点亮。
    const newest = shown === previous + 1 ? shown - 1 : -1;
    revealed.set(slide, shown);
    items.forEach((item, i) => {
      const on = i < shown;
      item.classList.toggle('is-in', on);
      item.classList.toggle('is-latest', i === newest);
      item.setAttribute('aria-hidden', String(!on));
    });
    slide.dataset.step = `${shown}/${total}`;
  };

  // 进页时决定初始状态：往后翻从头逐条出现，往回翻则整页已呈现。
  const activeIndex = () => slides.findIndex(slide => slide.classList.contains('active'));
  let lastIndex = activeIndex();
  const syncSlide = () => {
    const index = activeIndex();
    if (index < 0 || index === lastIndex) return;
    const slide = slides[index];
    const items = fragments.get(slide);
    const distance = index - lastIndex;
    // 进页先亮第一条，避免出现只有标题的空页；一次跳多页则整页呈现。
    if (items) paint(slide, distance === 1 ? Math.min(1, items.length) : items.length);
    lastIndex = index;
  };
  new MutationObserver(syncSlide).observe(document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ['class']
  });
  if (lastIndex >= 0 && fragments.has(slides[lastIndex])) paint(slides[lastIndex], Math.min(1, fragments.get(slides[lastIndex]).length));

  // 返回 true 表示这次操作被「揭示一条」消费掉，不应再翻页。
  const step = direction => {
    const index = activeIndex();
    if (index < 0) return false;
    const slide = slides[index];
    const items = fragments.get(slide);
    if (!items) return false;
    const shown = revealed.get(slide) ?? 0;
    if (direction > 0 && shown < items.length) {
      paint(slide, shown + 1);
      return true;
    }
    if (direction < 0 && shown > 0) {
      paint(slide, shown - 1);
      return true;
    }
    return false;
  };

  const hasSelection = () => {
    const selection = window.getSelection();
    return Boolean(selection && selection.toString().trim());
  };

  document.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target.closest('input, textarea, select')) return;
    const key = event.key;
    let direction = 0;
    if (key === 'ArrowRight' || key === 'ArrowDown' || key === 'PageDown' || key === ' ') direction = 1;
    else if (key === 'ArrowLeft' || key === 'ArrowUp' || key === 'PageUp') direction = -1;
    if (!direction) return;
    if (!step(direction)) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);

  document.addEventListener('click', event => {
    if (event.button !== 0) return;
    if (event.target.closest('a, input, textarea, select, label')) return;
    if (event.target.closest('#nav') && !event.target.closest('#nav button')) return;
    if (hasSelection()) return;
    if (!step(1)) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);

  let wheelBusy = false;
  document.addEventListener('wheel', event => {
    if (wheelBusy || Math.abs(event.deltaY) < 20) return;
    if (!step(event.deltaY > 0 ? 1 : -1)) return;
    wheelBusy = true;
    setTimeout(() => { wheelBusy = false; }, 380);
    event.stopPropagation();
  }, { capture: true, passive: true });

  // A click used to advance a slide even while the learner selected code to copy.
  document.addEventListener('click', event => {
    if (event.target.closest('pre, code, a, input, textarea, select, label')) {
      event.stopPropagation();
    }
  }, true);

  // Clipboard access is unavailable on some local-file and school-lab browsers.
  // Handle copy buttons in capture phase so the original optimistic handler cannot
  // leave learners without feedback when navigator.clipboard is blocked.
  document.addEventListener('click', async event => {
    const button = event.target.closest('.copybtn');
    if (!button) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const code = button.parentElement?.querySelector('pre')?.textContent || '';
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard API unavailable');
      await navigator.clipboard.writeText(code);
    } catch {
      const area = document.createElement('textarea');
      area.value = code;
      area.setAttribute('readonly', '');
      area.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
      document.body.append(area);
      area.select();
      const copied = document.execCommand('copy');
      area.remove();
      if (!copied) {
        button.textContent = '请手动复制';
        return;
      }
    }
    button.textContent = '已复制';
    setTimeout(() => { button.textContent = '复制'; }, 1500);
  }, true);

  // Swipe only when the gesture is horizontal and deliberate.
  let touchStart;
  document.addEventListener('touchstart', event => {
    const touch = event.changedTouches[0];
    touchStart = { x: touch.clientX, y: touch.clientY };
  }, { passive: true });
  document.addEventListener('touchend', event => {
    if (!touchStart || event.target.closest('pre, code, button, input, textarea, select')) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - touchStart.x;
    const dy = touch.clientY - touchStart.y;
    touchStart = undefined;
    if (Math.abs(dx) < 50 || Math.abs(dx) <= Math.abs(dy)) return;
    (dx < 0 ? next : previous).click();
  }, { passive: true });
})();
