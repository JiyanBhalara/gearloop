import { signIn, signUp, getSession, safeNext } from './session.js';

// Shared by login.html and signup.html (the form's data-mode says which one this is).
const form = document.getElementById('auth-form');
const errorBox = document.getElementById('error');
const info = document.getElementById('info');
const submit = document.getElementById('submit');
const next = safeNext(new URLSearchParams(location.search).get('next'));

// Keep "where to go after" when moving between the two pages.
const other = document.getElementById('other');
other.href = `${other.getAttribute('href')}?next=${encodeURIComponent(next)}`;

if (getSession()) location.replace(next); // already logged in

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  errorBox.hidden = true;
  info.hidden = true;
  const data = Object.fromEntries(new FormData(form));
  const label = submit.textContent;
  submit.disabled = true;
  submit.textContent = 'Please wait…';
  try {
    if (form.dataset.mode === 'signup') {
      const { needsConfirmation } = await signUp({ name: data.name.trim(), email: data.email.trim(), password: data.password });
      if (needsConfirmation) {
        info.textContent = 'Account created. Check your email for a confirmation link, then log in.';
        info.hidden = false;
        return;
      }
    } else {
      await signIn({ email: data.email.trim(), password: data.password });
    }
    location.replace(next);
  } catch (err) {
    errorBox.textContent = err.message;
    errorBox.hidden = false;
  } finally {
    submit.disabled = false;
    submit.textContent = label;
  }
});
