// 姓名弹窗：提交名字并触发开始回调
export function createModal({ onStart }) {
  const modal = document.getElementById('modal');
  const form = document.getElementById('modal-form');
  const input = document.getElementById('name-input');

  function submit(e) {
    if (e) e.preventDefault();
    const raw = (input.value || '').trim();
    const name = (raw || '朋友').slice(0, 12);
    modal.classList.add('hidden');
    document.body.classList.add('started');
    onStart(name);
  }

  form.addEventListener('submit', submit);

  return {
    focus() {
      input.focus();
    },
  };
}
