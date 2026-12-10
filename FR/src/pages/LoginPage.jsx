import { useRef, useState } from 'react';
import { FaUser } from 'react-icons/fa';
import { FiUser, FiEye, FiEyeOff } from 'react-icons/fi';
import { IoIosLock } from 'react-icons/io';
import { IoLockClosedOutline } from 'react-icons/io5';
import ZenoxLogo from '../assets/Zenox_Logo_nav.png';
import smartfixLogo from '../assets/smartfix_logo_cropped.png';
import plantPhoto from '../assets/LoginBg_cutout.png';

// Colours and shadows used here (brand-navy, brand-sky, shadow-card ...) are defined in
// src/index.css under @theme. LoginBg_cutout.png is LoginBg.png with its white background removed.

// One labelled input.
//   labelIcon: solid icon shown before the label text
//   icon:      outline icon shown inside the input box
//   rightSlot: optional button at the right end of the box (e.g. show password)
function InputField({ label, labelIcon: LabelIcon, icon: Icon, rightSlot, ...inputProps }) {
  return (
    <label className="block">
      <span className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-slate-800">
        <LabelIcon className="size-4 text-brand-navy" />
        {label}
      </span>
      <span className="group flex items-center gap-3 rounded-xl border border-sky-100 bg-sky-50 px-4 transition focus-within:border-brand-sky focus-within:bg-white focus-within:ring-4 focus-within:ring-brand-sky/15">
        <Icon className="size-5 shrink-0 text-slate-400 group-focus-within:text-brand-sky" />
        <input
          className="h-12 w-full bg-transparent text-sm text-slate-800 placeholder:text-slate-400 outline-none"
          {...inputProps}
        />
        {rightSlot}
      </span>
    </label>
  );
}

const LoginPage = ({ onLogin }) => {
  const [username, setUsername] = useState('');
  // Password is NOT kept in React state: a controlled input writes value="..." into the HTML,
  // which DevTools (Inspect → Elements) would show. The ref reads it only when the form is sent.
  const passwordRef = useRef(null);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  
  const handleSubmit = async (event) => {
    event.preventDefault();
    const password = passwordRef.current.value;
    if (!username.trim() || !password) {
      setError('Enter your username and password.');
      return;
    }
    setError('');
    setSigningIn(true);
    try {
      // No "Keep me signed in" option, so the session lasts 12 hours and ends when the tab closes.
      await onLogin({ username: username.trim(), password, remember: false });
    } catch (loginError) {
      setError(loginError.message);
      passwordRef.current.value = '';
      setSigningIn(false);
    }
  };

  return (
    <div className="relative h-screen w-full overflow-hidden bg-linear-to-br from-sky-50 via-white to-sky-100 text-slate-800">
      
      <img src={plantPhoto} alt="" className="absolute inset-0 size-full object-cover" />
      
      

      
      <section className="relative flex h-full items-center justify-start px-6 md:justify-start md:pl-16 lg:pl-32">
        <div className="w-full max-w-md animate-rise motion-reduce:animate-none">
          <h1 className="mb-1 text-3xl font-extrabold tracking-tight bg-brand-sky bg-clip-text text-transparent">
            Every plant. One pulse.
          </h1>
          <p className="mb-5 text-sm text-white">Live monitoring of all plant's facilities.</p>

          <form
            onSubmit={handleSubmit}
            noValidate
            className="space-y-4 rounded-2xl border border-sky-100 bg-white p-8 shadow-card"
          >
            <div className="mb-6 text-center">
              <img src={ZenoxLogo} alt="Zenox" className="mx-auto h-15 w-45" />
              <h2 className="mt-4 text-3xl font-bold tracking-tight text-slate-900">Welcome Back</h2>
              <p className="mt-1 text-sm text-slate-500">Sign in to your gas production control room</p>

            
            </div>

            <InputField
              label="Username"
              labelIcon={FaUser}
              icon={FiUser}
              type="text"
              autoComplete="username"
              autoFocus
              placeholder="Enter your operator username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />

            <InputField
              label="Password"
              labelIcon={IoIosLock}
              icon={IoLockClosedOutline}
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
              ref={passwordRef}
              rightSlot={
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="shrink-0 rounded-md p-1 text-slate-400 hover:text-brand-sky cursor-pointer"
                >
                  {showPassword ? <FiEyeOff className="size-5" /> : <FiEye className="size-5" />}
                </button>
              }
            />

            

            {error && (
              <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={signingIn}
              className="group flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-brand-sky text-sm font-semibold text-black shadow-lg shadow-indigo-500/20 transition hover:brightness-110 cursor-pointer disabled:cursor-wait disabled:opacity-70"
            >
              {signingIn ? 'Signing in…' : 'Sign In'}
             
            </button>

            <p className="flex items-center justify-center gap-2 pt-2 text-xs text-slate-500">
              Designed &amp; developed by
              <a href="https://www.smartfixautomation.com/" target="_blank" rel="noopener noreferrer">
              <img src={smartfixLogo} alt="Smartfix" className="h-4 w-auto" />
              </a>
            </p>
          </form>
        </div>
      </section>
    </div>
  );
};

export default LoginPage;
