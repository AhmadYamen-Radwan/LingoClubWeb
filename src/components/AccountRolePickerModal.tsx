import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import {
  ACCOUNT_ROLES,
  type AccountRole,
  getAccountRoleCopy,
} from '../utils/accountRole';

export const AccountRolePickerModal: React.FC<{
  isArabic: boolean;
  initialRole?: AccountRole | null;
  allowClose?: boolean;
  onSelect: (role: AccountRole) => Promise<void>;
  onClose?: () => void;
}> = ({ isArabic, initialRole = null, allowClose = false, onSelect, onClose }) => {
  const [selected, setSelected] = useState<AccountRole>(initialRole || 'STUDENT');
  const [saving, setSaving] = useState(false);

  const handleConfirm = async () => {
    setSaving(true);
    try {
      await onSelect(selected);
      onClose?.();
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="modal-root"
      role="dialog"
      aria-modal="true"
      aria-labelledby="role-picker-title"
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid="account-role-picker-modal"
    >
      <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 680 }}>
        <div className="stack-xs" style={{ gap: 4 }}>
          <h2 id="role-picker-title" className="card-title" style={{ margin: 0, fontSize: '1.25rem' }}>
            {isArabic ? 'كيف ستستخدم LingoClub Studio؟' : 'How will you use LingoClub Studio?'}
          </h2>
          <p className="small muted" style={{ margin: 0, lineHeight: 1.5 }}>
            {isArabic
              ? 'اختر نوع حسابك لتخصيص الواجهة والأدوات المناسبة لك. يمكنك تحديثه لاحقاً من الملف الشخصي.'
              : 'Pick your experience so the app shows only the tools you need. You can adjust this later in Profile.'}
          </p>
        </div>

        <div className="role-picker-grid">
          {ACCOUNT_ROLES.map((role) => {
            const info = getAccountRoleCopy(role, isArabic);
            const active = selected === role;
            return (
              <button
                key={role}
                type="button"
                className={`role-picker-card ${active ? 'is-selected' : ''}`}
                aria-pressed={active}
                data-testid={`role-option-${role.toLowerCase()}`}
                onClick={() => setSelected(role)}
              >
                <div className="row-between" style={{ width: '100%', gap: 8 }}>
                  <span style={{ fontSize: '1.5rem', lineHeight: 1 }} aria-hidden="true">
                    {info.icon}
                  </span>
                  <span className={`badge-pill xs ${active ? 'is-active-role' : ''}`}>
                    {active ? <Check size={12} aria-hidden="true" /> : null}
                    <span>{info.badge}</span>
                  </span>
                </div>
                <strong className="small" style={{ textAlign: 'start' }}>{info.title}</strong>
                <span className="xs muted" style={{ textAlign: 'start', lineHeight: 1.45 }}>
                  {info.summary}
                </span>
                <ul className="role-picker-bullets">
                  {info.bullets.map((b) => (
                    <li key={b} className="xs">
                      {b}
                    </li>
                  ))}
                </ul>
              </button>
            );
          })}
        </div>

        <div className="tutor-modal-footer">
          {allowClose && onClose ? (
            <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>
              {isArabic ? 'إلغاء' : 'Cancel'}
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-primary"
            style={{ minHeight: 44 }}
            disabled={saving}
            data-testid="role-picker-confirm-btn"
            onClick={() => void handleConfirm()}
          >
            {saving
              ? isArabic ? 'جارٍ الحفظ...' : 'Saving...'
              : isArabic ? 'متابعة' : 'Continue'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
