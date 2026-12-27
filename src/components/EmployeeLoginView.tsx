import React, { useEffect, useRef, useState } from 'react';
import { Check, Eye, EyeOff, IdCard, Loader2, Lock } from 'lucide-react';

import type { UserRole } from '../types';

interface EmployeeLoginViewProps {
  configured: boolean;
  onAuthenticated: (
    token: string,
    employeeId: string,
    role: UserRole,
    roleLabel: string
  ) => void;
  onConfiguredChange: (configured: boolean) => void;
}

const REMEMBER_ID_KEY = 'walton_emp_id';

export const EmployeeLoginView: React.FC<EmployeeLoginViewProps> = ({
  configured,
  onAuthenticated,
  onConfiguredChange,
}) => {
  const [lampOn, setLampOn] = useState(false);
  const [lampColorIndex, setLampColorIndex] = useState(-1);
  const [cordPulling, setCordPulling] = useState(false);

  const [empId, setEmpId] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(false);
  const [capsOn, setCapsOn] = useState(false);
  const [showForgotNote, setShowForgotNote] = useState(false);

  const [idErr, setIdErr] = useState('');
  const [pwErr, setPwErr] = useState('');
  const [confirmErr, setConfirmErr] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [shaking, setShaking] = useState(false);
  const [toast, setToast] = useState<{ msg: string; isErr: boolean } | null>(null);

  const empIdRef = useRef<HTMLInputElement>(null);
  const pwRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);
  const cordTimerRef = useRef<number | null>(null);
  const shakeTimerRef = useRef<number | null>(null);
  const navTimerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(REMEMBER_ID_KEY);
      if (saved && /^\d{1,10}$/.test(saved)) {
        setEmpId(saved);
        setRemember(true);
      } else if (!configured) {
        setEmpId('40736');
      }
    } catch {
      if (!configured) setEmpId('40736');
    }
    return () => {
      if (cordTimerRef.current) window.clearTimeout(cordTimerRef.current);
      if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
      if (navTimerRef.current) window.clearTimeout(navTimerRef.current);
    };
  }, [configured]);

  const triggerShake = () => {
    setShaking(false);
    if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
    window.requestAnimationFrame(() => {
      setShaking(true);
      shakeTimerRef.current = window.setTimeout(() => setShaking(false), 420);
    });
  };

  const handleToggleLamp = () => {
    setCordPulling(true);
    if (cordTimerRef.current) window.clearTimeout(cordTimerRef.current);
    cordTimerRef.current = window.setTimeout(() => setCordPulling(false), 180);

    setLampOn((prev) => {
      const next = !prev;
      if (next) {
        setLampColorIndex((c) => (c + 1) % 6);
      }
      return next;
    });
  };

  const handlePasswordKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === 'function') {
      setCapsOn(e.getModifierState('CapsLock'));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setToast(null);
    setIdErr('');
    setPwErr('');
    setConfirmErr('');

    const cleanId = empId.trim();
    let valid = true;
    let firstInvalid: 'id' | 'pw' | 'confirm' | null = null;

    if (!cleanId) {
      setIdErr('Enter your Employee ID');
      valid = false;
      firstInvalid = firstInvalid || 'id';
    } else if (cleanId.length < 4) {
      setIdErr('Employee ID must be at least 4 digits');
      valid = false;
      firstInvalid = firstInvalid || 'id';
    }

    if (!password) {
      setPwErr('Enter your password');
      valid = false;
      firstInvalid = firstInvalid || 'pw';
    } else if (password.length < 6) {
      setPwErr('Password must be at least 6 characters');
      valid = false;
      firstInvalid = firstInvalid || 'pw';
    }

    if (!configured && password !== confirmPassword) {
      setConfirmErr('Passwords do not match');
      valid = false;
      firstInvalid = firstInvalid || 'confirm';
    }

    if (!valid) {
      triggerShake();
      if (firstInvalid === 'id') empIdRef.current?.focus();
      else if (firstInvalid === 'pw') pwRef.current?.focus();
      else if (firstInvalid === 'confirm') confirmRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = configured ? '/api/auth/login' : '/api/auth/setup';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ empId: cleanId, password }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        employeeId?: string;
        role?: UserRole;
        roleLabel?: string;
        error?: string;
      };

      if (!res.ok) {
        if (res.status === 409 && !configured) {
          onConfiguredChange(true);
        }
        setToast({
          msg: data.error || 'Invalid Employee ID or password.',
          isErr: true,
        });
        triggerShake();
        pwRef.current?.focus();
        return;
      }

      if (!data.token || !data.employeeId) {
        setToast({ msg: 'Unexpected response from server.', isErr: true });
        triggerShake();
        return;
      }

      try {
        if (remember) localStorage.setItem(REMEMBER_ID_KEY, cleanId);
        else localStorage.removeItem(REMEMBER_ID_KEY);
      } catch {
        // ignore storage errors
      }

      if (!configured) {
        onConfiguredChange(true);
      }

      const verifiedRole: UserRole = data.role || 'admin';
      const verifiedLabel = data.roleLabel || 'Staff';

      setToast({
        msg: `Welcome, ${verifiedLabel} (ID ${data.employeeId})`,
        isErr: false,
      });

      const token = data.token;
      const verifiedEmpId = data.employeeId;
      navTimerRef.current = window.setTimeout(() => {
        onAuthenticated(token, verifiedEmpId, verifiedRole, verifiedLabel);
      }, 650);
    } catch {
      setToast({
        msg: 'Unable to reach the login server. Please try again.',
        isErr: true,
      });
      triggerShake();
    } finally {
      setSubmitting(false);
    }
  };

  const activeColorAttr = lampColorIndex >= 0 ? String(lampColorIndex) : '0';

  return (
    <div
      className={`wl-root ${lampOn ? 'is-on' : 'is-off'}`}
      data-lamp-color={activeColorAttr}
    >
      <div className="wl-glow" aria-hidden="true" />

      <section className="wl-stage">
        <button
          type="button"
          className="wl-lamp"
          onClick={handleToggleLamp}
          aria-pressed={lampOn}
          aria-label={
            lampOn
              ? 'Pull the cord to turn the lamp off'
              : 'Pull the cord to turn the lamp on'
          }
        >
          <svg
            width="220"
            height="290"
            viewBox="0 0 260 320"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="wlBeamGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" className="wl-beam-stop-top" />
                <stop offset="1" className="wl-beam-stop-bottom" />
              </linearGradient>
            </defs>
            <polygon
              className="wl-beam"
              points="100,100 200,100 252,304 48,304"
              fill="url(#wlBeamGrad)"
            />
            <ellipse cx="128" cy="306" rx="64" ry="11" fill="#3a4256" />
            <path
              d="M128 296 L96 176"
              stroke="#3a4256"
              strokeWidth="10"
              strokeLinecap="round"
            />
            <path
              d="M96 176 L150 96"
              stroke="#3a4256"
              strokeWidth="10"
              strokeLinecap="round"
            />
            <circle cx="96" cy="176" r="8" fill="#e8c96a" />
            <path d="M100 96 Q150 20 200 96 Z" fill="#3a4256" />
            <ellipse cx="150" cy="96" rx="50" ry="8" fill="#e8c96a" />
            <circle className="wl-bulb" cx="150" cy="100" r="9" />
            <g className={`wl-cord ${cordPulling ? 'is-pull' : ''}`}>
              <line
                x1="190"
                y1="98"
                x2="190"
                y2="170"
                stroke="#c9ced9"
                strokeWidth="2"
              />
              <circle cx="190" cy="178" r="7" fill="#e8c96a" />
            </g>
          </svg>
        </button>

        <button
          type="button"
          className="wl-hint"
          onClick={handleToggleLamp}
          aria-pressed={lampOn}
        >
          {lampOn ? 'Turn Off' : 'Turn On'}
        </button>
      </section>

      <main
        className={`wl-card ${lampOn ? 'is-visible' : 'is-locked'} ${
          shaking ? 'is-shake' : ''
        }`}
      >
        <header className="text-center">
          <div className="wl-logo-well" aria-label="Walton">
            <svg
              className="block"
              width="170"
              height="89"
              viewBox="0 0 6030 3150"
              role="img"
              aria-label="Walton logo"
            >
              <path
                fill="#b71317"
                d="M 2333.73 796.677 C 2336.91 793.062 2339.68 789.108 2342.56 785.255 C 2359.78 762.267 2376.31 738.758 2393.28 715.584 C 2462.52 620.981 2530.61 525.527 2599.96 431.002 C 2645.58 368.809 2689.84 305.6 2735.42 243.382 C 2785.72 174.738 2873.26 104.444 2960 93.1652 C 3000.77 87.865 3039.91 91.6706 3077.99 107.153 C 3139.75 132.258 3198.67 188.938 3234.58 244.339 C 3291.66 332.406 3346.98 421.739 3402.18 510.996 C 3411.75 526.476 3422.66 542.413 3431.34 558.246 C 3430.49 559.833 3429.67 561.435 3428.77 562.991 C 3412.84 590.463 3396.25 617.717 3379.39 644.622 C 3368.79 661.53 3357.78 678.251 3344.82 693.426 C 3337.05 702.525 3328.58 711.03 3321.13 720.393 C 3330.18 741.547 3339.25 762.734 3350.13 783.001 C 3431.65 934.75 3568.05 1067.61 3741 1103.83 C 3750.11 1105.74 3759.32 1107.14 3768.44 1109 L 3931.73 1377.2 C 3902.77 1425.17 3871.62 1471.77 3839.97 1518 C 3839.97 1518.01 3838.5 1520.15 3838.49 1520.15 C 3803.12 1569.85 3765.74 1619.8 3719.5 1659.98 C 3675.34 1698.37 3596.39 1753.98 3531 1756.33 C 3379.12 1761.79 3268.19 1613.47 3204.67 1494.22 C 3198.71 1483.03 3193.09 1471.65 3187.06 1460.49 C 3177.19 1442.2 3165.91 1424.7 3155.7 1406.59 C 3089.95 1289.97 3029.99 1170.06 2960.35 1055.72 C 2951.95 1041.94 2943.13 1028.27 2933.92 1015.01 C 2917.92 991.951 2901.69 968.215 2877.23 953.615 C 2864.56 958.121 2852.36 963.814 2839.74 968.464 C 2765.58 995.808 2688.16 1007.01 2610.5 997.68 C 2499.72 984.367 2411.03 918.992 2352.06 826.456 C 2345.79 816.625 2340.25 806.344 2333.73 796.677 z"
              />
              <path
                fill="#21419b"
                d="M 1347.11 165.991 C 1354.08 165.917 1361.04 165.891 1368 165.882 C 1542.66 165.654 1717.34 165.488 1892 165.638 C 1911.83 165.655 1931.69 164.621 1951.5 164.824 C 1951.51 164.824 1954.49 164.877 1954.5 164.877 C 2060.75 167.681 2146.1 243.841 2200.03 329.499 C 2203.53 335.063 2207 340.66 2210.4 346.286 C 2254.96 419.982 2299.96 493.327 2346.19 565.994 C 2346.19 566 2348.48 569.56 2348.49 569.566 C 2359.62 586.842 2370.65 604.2 2382.34 621.109 L 2258.06 791.453 C 2267.15 807.406 2275.71 823.653 2284.86 839.568 C 2361.86 973.452 2486.4 1057.61 2642.5 1063.86 C 2652.56 1064.26 2662.63 1064.38 2672.69 1064.44 C 2674.13 1067.22 2675.62 1069.78 2677.32 1072.41 C 2708.21 1120.15 2739.67 1167.54 2770.39 1215.38 C 2802.31 1265.1 2835.5 1314.06 2867.17 1363.93 C 2875.5 1377.05 2876.85 1381.4 2866.77 1393.42 C 2856.94 1405.14 2848.27 1417.18 2839.93 1429.99 C 2813.43 1470.65 2788.78 1512.5 2762.05 1553 C 2734.68 1594.47 2694.96 1653.49 2654.49 1683.02 C 2609.37 1715.94 2547.72 1743.09 2490.69 1737.5 C 2402 1728.8 2349.89 1695.11 2288.43 1629.18 C 2250.43 1588.41 2215.42 1539.62 2185.23 1493.41 C 2163.62 1460.34 2143.05 1426.6 2123.21 1392.44 C 2102.85 1357.39 2079.09 1311.74 2058.08 1277.44 C 2058.08 1277.43 2055.24 1272.87 2055.24 1272.86 C 1983.01 1155.7 1909.08 1039.56 1835.23 923.415 C 1835.22 923.409 1831.12 917.006 1831.12 917 C 1814.82 891.843 1798.86 866.432 1782.78 841.133 C 1715.02 734.549 1646.36 628.546 1578.49 522.039 C 1540.88 463.023 1502.2 404.682 1464.6 345.671 C 1464.59 345.665 1462.91 343.007 1462.91 343.001 C 1440.38 308.09 1417.62 273.333 1394.87 238.567 C 1379.03 214.356 1362.38 190.552 1347.11 165.991 z"
              />
              <path
                fill="#21419b"
                d="M 1159.76 1979.98 L 1480.83 1980.44 C 1479.79 1984.22 1478.73 1987.99 1477.58 1991.74 C 1444.37 2099.46 1412.77 2207.68 1379.74 2315.46 C 1357.16 2389.17 1335.65 2463.26 1312.59 2536.82 C 1290.74 2606.52 1270.64 2676.79 1248.77 2746.49 C 1235.29 2789.44 1223.22 2832.87 1209.45 2875.73 C 1206.12 2886.11 1201.95 2896.93 1195.04 2905.52 C 1172.34 2933.78 1149.47 2933.46 1115.5 2933.47 C 1060.35 2933.5 1005.14 2934 949.999 2933.43 C 945.83 2933.39 941.661 2933.29 937.499 2933.03 C 900.328 2930.64 879.04 2908.79 867.638 2874.58 C 867.635 2874.57 865.79 2869.01 865.787 2869 C 828.381 2751.82 789.913 2634.95 751.789 2518 C 750.548 2514.2 749.769 2510.43 748.695 2506.59 C 748.693 2506.6 747.609 2510.09 747.607 2510.1 C 728.198 2569.35 709.176 2628.74 689.762 2688 C 669.471 2749.94 650.091 2812.23 629.319 2874 C 625.276 2886.02 620.546 2897.47 612.184 2907.16 C 589.312 2933.68 566.189 2933.46 533 2933.47 C 477.847 2933.48 422.646 2934.02 367.5 2933.44 C 357.778 2933.34 347.576 2933.14 338.119 2930.62 C 310.643 2923.29 295.932 2902.41 287.7 2876.55 C 282.942 2861.6 278.533 2846.52 273.996 2831.51 C 194.231 2567.52 112.973 2303.99 33.2348 2040 C 27.2927 2020.33 20.2639 2000.68 15.71 1980.64 L 332.27 1980.57 L 481.31 2488.07 C 483.181 2481.92 484.529 2475.71 486.135 2469.5 C 498.506 2421.61 511.304 2373.81 523.981 2326 C 548.976 2231.75 573.089 2137.23 598.508 2043.1 C 601.553 2031.82 605.222 2020.67 611.95 2011 C 627.656 1988.43 648.525 1981.18 674.999 1980.82 C 678.666 1980.77 682.333 1980.76 686 1980.76 C 731.652 1980.75 777.356 1980.32 823.001 1980.81 C 825.168 1980.83 827.336 1980.87 829.501 1980.95 C 864.734 1982.27 888.357 2002.4 897.625 2036.12 C 898.437 2039.08 899.279 2042.03 900.047 2045 C 938.103 2192.15 978.032 2338.84 1015.82 2486.06 L 1159.76 1979.98 z"
              />
              <path
                fill="#21419b"
                d="M 4233.5 1980.81 C 4320 1980.81 4406.5 1980.85 4493 1980.82 C 4517.99 1980.81 4543.01 1980.66 4568 1981 C 4775.95 1983.81 4869.42 2083.55 4871.69 2288.5 C 4872.36 2349.13 4871.81 2409.92 4871.8 2470.5 C 4871.79 2523.63 4872.53 2576.88 4871.64 2630 C 4870.11 2721.24 4848.88 2819.9 4771 2876.92 C 4705.53 2924.86 4630.07 2932.92 4552 2933.4 C 4447.18 2934.04 4342.32 2933.49 4237.5 2933.45 C 4217.16 2933.44 4196.81 2933.44 4176.5 2932.41 C 3980.25 2922.42 3900.14 2815.28 3897.63 2625.5 C 3897.63 2625.49 3897.55 2618.51 3897.55 2618.5 C 3896.91 2527.87 3897.54 2437.09 3897.47 2346.5 C 3897.44 2297.85 3896.55 2248.86 3905.29 2201 C 3933.8 2044.92 4038.72 1985.68 4190.5 1981.21 C 4204.83 1980.79 4219.17 1980.81 4233.5 1980.81 z"
              />
              <path
                fill="#ffffff"
                d="M 4332.5 2274.28 C 4373.67 2274.28 4414.84 2273.95 4456 2274.38 C 4490.2 2274.74 4519.11 2283.47 4543.64 2308.35 C 4567.25 2332.29 4575.12 2359.62 4575.62 2392.5 C 4575.62 2392.51 4575.66 2396.49 4575.66 2396.5 C 4575.94 2438.31 4576.03 2480.2 4575.61 2522 C 4575.58 2524.33 4575.51 2526.67 4575.44 2529 C 4574.5 2561.96 4560.88 2592.95 4535.01 2613.99 C 4507.67 2636.2 4482.78 2640.12 4448.5 2640.15 C 4403.33 2640.19 4358.16 2640.63 4313 2640.08 C 4305.48 2639.98 4297.96 2639.74 4290.5 2638.79 C 4237.71 2632.07 4194.16 2584.66 4194.07 2531 C 4194 2483.83 4193.52 2436.66 4194.04 2389.5 C 4194.12 2381.77 4194.33 2374.1 4195.81 2366.49 C 4206.77 2310.1 4252.03 2275.87 4308.5 2274.47 C 4316.5 2274.27 4324.5 2274.28 4332.5 2274.28 z"
              />
              <path
                fill="#21419b"
                d="M 3396.27 731.554 C 3415.63 710.613 3439.59 669.429 3453.46 646.907 C 3453.46 646.901 3455.4 643.757 3455.4 643.751 C 3474.6 611.727 3493.23 579.37 3511.83 546.999 C 3511.84 546.992 3514.74 541.918 3514.74 541.911 C 3527.07 520.208 3539.21 498.409 3551.36 476.608 C 3565.72 450.832 3579.36 424.539 3594.11 398.998 C 3596.64 394.618 3599.24 390.274 3601.96 386.01 C 3659.27 296.209 3741.72 211.536 3838 163.777 C 3892.94 136.526 3945.87 120.951 4007.5 120.131 C 4007.51 120.131 4012.49 120.083 4012.5 120.083 C 4197.98 118.811 4383.51 120.238 4569 120.057 C 4591.48 120.035 4614.02 120.399 4636.5 120.05 C 4640.31 119.99 4644.11 119.707 4647.88 119.247 C 4643.87 124.341 4639.62 129.236 4635.61 134.325 C 4622.25 151.252 4610.48 169.371 4598.65 187.394 C 4571.12 229.325 4545.16 272.263 4518.24 314.585 C 4518.23 314.591 4514.2 321.089 4514.2 321.096 C 4505.52 335.24 4496.97 349.472 4488.22 363.572 C 4416.46 479.204 4348.5 597.191 4276.63 712.746 C 4276.62 712.752 4274.92 715.447 4274.92 715.453 C 4207.91 821.595 4127.74 931.883 4018.52 998.024 C 3928.32 1052.64 3827.36 1062.88 3726.5 1034.12 C 3617.32 1002.99 3522.48 924.175 3457.21 832.895 C 3434.25 800.785 3412.83 767.389 3396.27 731.554 z"
              />
              <path
                fill="#21419b"
                d="M 1294.15 2933.45 C 1298.95 2917.24 1304.23 2901.16 1309.2 2885 C 1378.76 2658.71 1446.56 2431.87 1515.7 2205.45 C 1532.47 2150.5 1548.56 2095.29 1565.78 2040.48 C 1569.57 2028.41 1574.39 2016.35 1582.49 2006.47 C 1599.18 1986.11 1620.32 1981 1645.5 1980.79 C 1645.51 1980.79 1650.99 1980.77 1651 1980.77 C 1752.33 1980.57 1853.67 1980.85 1955 1980.82 C 1961.57 1980.82 2017.03 1979.4 2031.53 1982.65 C 2062.93 1989.7 2078.64 2013.35 2087.52 2042.41 C 2145.22 2231.2 2202.6 2420.11 2259.99 2609 C 2292.82 2717.09 2325.03 2825.47 2359.31 2933.1 L 2035.26 2933.21 L 1977.87 2725.27 L 1675.63 2725.26 L 1617.15 2933.23 L 1294.15 2933.45 z"
              />
              <path
                fill="#ffffff"
                d="M 1826.86 2185.21 L 1920.81 2528.41 L 1732.38 2528.23 L 1826.86 2185.21 z"
              />
              <path
                fill="#21419b"
                d="M 2916.12 1980.77 L 3795.15 1981.03 L 3795.01 2245.56 L 3516.81 2245.85 L 3517.01 2933.22 L 3193.99 2933.6 L 3194.14 2245.62 L 2916.29 2245.81 L 2916.12 1980.77 z"
              />
              <path
                fill="#21419b"
                d="M 2448.42 1979.29 L 2771.02 1979 L 2770.91 2668.94 L 3091.85 2669.22 L 3091.76 2933.33 C 3087.17 2933.39 3082.59 2933.45 3078 2933.46 C 2932.01 2933.9 2785.99 2933.53 2640 2933.44 C 2596.35 2933.41 2552.64 2934.01 2509 2933.42 C 2497.89 2933.27 2485.69 2933.12 2475.41 2928.33 C 2453.41 2918.07 2448.84 2898.87 2448.59 2876.5 C 2448.59 2876.49 2448.54 2871.51 2448.54 2871.5 C 2448.03 2769.34 2448.58 2667.16 2448.56 2565 C 2448.54 2369.77 2449.62 2174.52 2448.42 1979.29 z"
              />
              <path
                fill="#21419b"
                d="M 5656.83 1980.71 L 5979.52 1980.99 C 5979.34 1994.32 5979.27 2007.66 5979.25 2021 C 5978.91 2229.66 5979.25 2438.33 5979.23 2647 C 5979.23 2722.32 5979.92 2797.69 5979.2 2873 C 5979.08 2885.65 5979.15 2898.7 5972.47 2909.9 C 5959.52 2931.6 5939.99 2933.05 5917 2933.4 C 5908.5 2933.52 5900 2933.48 5891.5 2933.46 C 5834.68 2933.34 5777.81 2934.04 5721 2933.44 C 5716.67 2933.39 5712.33 2933.31 5708 2933.03 C 5667.55 2930.42 5636.94 2908.56 5611.43 2878.26 C 5588.31 2850.79 5566.03 2822.57 5543.23 2794.84 C 5482.87 2721.46 5423.35 2647.36 5362.72 2574.21 C 5341.11 2548.14 5320.32 2521.24 5297.96 2495.81 L 5298.27 2933.21 L 4975.42 2933.42 C 4975.52 2683.78 4975.37 2434.14 4975.46 2184.5 C 4975.47 2137.09 4974.78 2089.06 4975.47 2041.5 C 4975.62 2031.17 4975.9 2020.65 4979.99 2011 C 4990.23 1986.85 5010.72 1981.14 5035 1980.82 C 5046.16 1980.67 5057.34 1980.74 5068.5 1980.78 C 5125.15 1980.95 5181.86 1980.14 5238.5 1980.82 C 5240.67 1980.85 5242.83 1980.89 5245 1980.97 C 5285.76 1982.51 5320.17 2007.93 5345.38 2038.34 C 5345.38 2038.34 5347.09 2040.44 5347.1 2040.45 C 5427.17 2138.99 5507.77 2237.12 5588.1 2335.45 C 5611.04 2363.53 5633.58 2392.1 5657.09 2419.7 L 5656.83 1980.71 z"
              />
            </svg>
          </div>
          <p className="mt-4 text-[13px] font-bold tracking-[0.28em] text-[#6b7689]">
            PCB &amp; PCBA
          </p>
          <h1 className="mt-2.5 mb-1 text-[30px] font-extrabold tracking-[-0.02em] text-[#1d2433]">
            {configured ? 'Welcome' : 'Admin Setup'}
          </h1>
          <p className="m-0 text-[15px] text-[#6b7689]">
            {configured
              ? 'Login with your department ID'
              : 'Set your Admin ID & password first'}
          </p>
        </header>

        <form onSubmit={handleSubmit} noValidate className="mt-[26px]">
          <div className={`relative mb-[18px] ${idErr ? 'wl-field-invalid' : ''}`}>
            <label className="wl-inset">
              <IdCard
                className="wl-icon h-5 w-5 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <input
                ref={empIdRef}
                id="empId"
                name="empId"
                type="text"
                inputMode="numeric"
                autoComplete="username"
                placeholder="Employee ID"
                maxLength={10}
                value={empId}
                onChange={(e) => {
                  setEmpId(e.target.value.replace(/\D/g, ''));
                  setIdErr('');
                  setToast(null);
                }}
                aria-describedby="idErr"
                className="min-w-0 flex-1 border-0 bg-transparent text-[16px] text-[#1d2433] placeholder-[#6b7689]/85 outline-none"
              />
            </label>
            <div
              id="idErr"
              role="alert"
              className="mt-1.5 ml-[18px] min-h-[18px] text-[13px] text-[#c2353d]"
            >
              {idErr}
            </div>
          </div>

          <div className={`relative mb-[18px] ${pwErr ? 'wl-field-invalid' : ''}`}>
            <label className="wl-inset">
              <Lock
                className="wl-icon h-5 w-5 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <input
                ref={pwRef}
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={configured ? 'current-password' : 'new-password'}
                placeholder="Password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setPwErr('');
                  setToast(null);
                }}
                onKeyUp={handlePasswordKey}
                aria-describedby="pwErr"
                className="min-w-0 flex-1 border-0 bg-transparent text-[16px] text-[#1d2433] placeholder-[#6b7689]/85 outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setShowPassword((prev) => !prev);
                  pwRef.current?.focus();
                }}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                className="-mr-1.5 grid shrink-0 cursor-pointer place-items-center rounded-full p-1.5 text-[#6b7689] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1549a8]"
              >
                {showPassword ? (
                  <EyeOff className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
                ) : (
                  <Eye className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
                )}
              </button>
            </label>
            <div
              id="pwErr"
              role="alert"
              className="mt-1.5 ml-[18px] min-h-[18px] text-[13px] text-[#c2353d]"
            >
              {pwErr}
            </div>
          </div>

          {!configured && (
            <div
              className={`relative mb-[18px] ${
                confirmErr ? 'wl-field-invalid' : ''
              }`}
            >
              <label className="wl-inset">
                <Lock
                  className="wl-icon h-5 w-5 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <input
                  ref={confirmRef}
                  id="confirmPassword"
                  name="confirmPassword"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Confirm Password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setConfirmErr('');
                    setToast(null);
                  }}
                  onKeyUp={handlePasswordKey}
                  aria-describedby="confirmErr"
                  className="min-w-0 flex-1 border-0 bg-transparent text-[16px] text-[#1d2433] placeholder-[#6b7689]/85 outline-none"
                />
              </label>
              <div
                id="confirmErr"
                role="alert"
                className="mt-1.5 ml-[18px] min-h-[18px] text-[13px] text-[#c2353d]"
              >
                {confirmErr}
              </div>
            </div>
          )}

          {capsOn && (
            <div className="-mt-2.5 mr-1 mb-3.5 ml-1 text-[12px] text-[#c2353d]">
              Caps Lock is on
            </div>
          )}

          <div className="mt-1 mr-1 mb-[22px] ml-1 flex items-center justify-between text-[14px]">
            <label className="inline-flex cursor-pointer items-center gap-2.5 text-[#6b7689] select-none">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="wl-check-input pointer-events-none absolute opacity-0"
              />
              <span className="wl-check-box">
                <Check
                  className="h-3.5 w-3.5 scale-[0.6] text-white opacity-0 transition-all duration-200"
                  strokeWidth={3}
                  aria-hidden="true"
                />
              </span>
              Remember me
            </label>

            {configured && (
              <button
                type="button"
                onClick={() => setShowForgotNote((prev) => !prev)}
                className="cursor-pointer border-0 bg-transparent p-0 text-[14px] font-semibold text-[#1549a8] hover:underline"
              >
                Forgot password?
              </button>
            )}
          </div>

          <button type="submit" disabled={submitting} className="wl-btn">
            {submitting ? (
              <Loader2 className="h-[22px] w-[22px] animate-spin text-[#1549a8]" />
            ) : (
              <span>{configured ? 'LOGIN' : 'SAVE & LOGIN'}</span>
            )}
          </button>

          {showForgotNote && configured && (
            <p className="mt-3.5 mr-1 ml-1 text-center text-[13px] leading-[1.5] text-[#6b7689]">
              Ask your QM head to reset your password. Keep your Employee ID ready.
            </p>
          )}

          <p
            role="status"
            aria-live="polite"
            className={`mt-[18px] mr-1 ml-1 min-h-[20px] text-center text-[14px] font-semibold transition-opacity duration-300 ${
              toast ? 'opacity-100' : 'opacity-0'
            } ${toast?.isErr ? 'text-[#c2353d]' : 'text-[#1f8a5b]'}`}
          >
            {toast?.msg || ''}
          </p>
        </form>

        <p className="mt-[26px] mb-0 text-center text-[12px] tracking-[0.04em] text-[#6b7689]">
          PCB &amp; PCBA Manufacturing
        </p>
      </main>
    </div>
  );
};
