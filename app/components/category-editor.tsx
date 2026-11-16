"use client";
import { categoryIcons, categoryColors, categoryIconLabels, categoryColorLabels, type Appearance } from "../lib/category-appearance";
import { Icon } from "./icons";
import { DialogFrame } from "./ui";

export function CategoryEditor({ name, icon, color, kind, busy, error, onName, onIcon, onColor, onSave, onDelete, onClose }: {
  name: string; icon: Appearance["icon"]; color: Appearance["tone"]; kind: string; busy: boolean; error?: string;
  onName: (value: string) => void; onIcon: (value: Appearance["icon"]) => void; onColor: (value: Appearance["tone"]) => void;
  onSave: (event: React.FormEvent) => void; onDelete: () => void; onClose: () => void;
}) {
  return <DialogFrame titleId="category-editor-title" title="Editar categoria" onClose={onClose} protectChanges busy={busy} className="category-editor">
    {close => <form onSubmit={onSave} aria-busy={busy}>
      <label className="category-name-field">Nome<input autoFocus maxLength={60} required value={name} disabled={busy} onChange={event => onName(event.target.value)}/></label>
      <fieldset disabled={busy}><legend>Cor</legend><div className="category-color-options">{categoryColors.map((value, index) => <label className="category-choice" key={value}><input type="radio" name="category-color" value={value} checked={color === value} onChange={() => onColor(value)} aria-label={categoryColorLabels[index]}/><span className={`category-symbol tone-${value}`}>{color === value && <Icon name="check"/>}</span></label>)}</div></fieldset>
      <fieldset disabled={busy}><legend>Ícone</legend><div className="category-icon-options">{categoryIcons.map((value, index) => <label className="category-choice" key={value}><input type="radio" name="category-icon" value={value} checked={icon === value} onChange={() => onIcon(value)} aria-label={categoryIconLabels[index]}/><span className={`category-symbol tone-${color}`}><Icon name={value} size={24}/></span></label>)}</div></fieldset>
      <p className="category-kind-note">Categoria de {kind === "income" ? "entrada" : "gasto"}. Os lançamentos existentes serão preservados.</p>
      {error && <p role="alert" className="delete-confirm-error">{error}</p>}
      <div className="category-editor-actions"><button className="primary" disabled={busy} type="submit">{busy ? "Salvando…" : "Salvar alterações"}</button><button className="secondary" disabled={busy} type="button" onClick={close}>Cancelar</button><button className="danger-button" disabled={busy} type="button" onClick={onDelete}><Icon name="trash"/>Excluir categoria</button></div>
    </form>}
  </DialogFrame>;
}
