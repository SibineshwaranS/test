import React from 'react';
import { Code2 } from 'lucide-react';

export default function BrandLogo({ dark = true, subtitle = 'Velai Illa Pattadhari' }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 text-white shadow-sm">
        <Code2 className="h-5 w-5" strokeWidth={2.2} />
      </div>
      <div className="leading-tight">
        <div className={`text-sm font-bold tracking-tight ${dark ? 'text-white' : 'text-slate-900'}`}>
          Velai Illa Pattadhari <span className="text-brand-500">Assessment</span>
        </div>
        {subtitle && (
          <div className={`text-[10px] font-medium uppercase tracking-wider ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
            {subtitle}
          </div>
        )}
      </div>
    </div>
  );
}
