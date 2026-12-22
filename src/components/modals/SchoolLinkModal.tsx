import React, { useEffect, useState } from "react";
import { Button, Modal } from "@heroui/react";
import { sanitizeResourceUrl } from "../../utils/sanitize.js";
import type { SchoolLink, SchoolLinkCategory } from "@/types/academic";

interface SchoolLinkModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (link: Omit<SchoolLink, "id">) => void;
}

const CATEGORIES: SchoolLinkCategory[] = [
  "Portal",
  "Courses",
  "Mail",
  "Library",
  "Schedule",
];

export function SchoolLinkModal({
  isOpen,
  onOpenChange,
  onSave,
}: SchoolLinkModalProps) {
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [category, setCategory] = useState<SchoolLinkCategory>("Portal");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setError(null);
      setLabel("");
      setUrl("");
      setCategory("Portal");
    }
  }, [isOpen]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setError(null);

    const cleanLabel = label.trim();
    if (!cleanLabel) {
      setError("Enter a website name.");
      return;
    }

    const safeUrl = sanitizeResourceUrl(url.trim());
    if (!safeUrl) {
      setError("Enter a valid website URL (e.g. portal.university.edu).");
      return;
    }

    onSave({
      label: cleanLabel,
      url: safeUrl,
      category,
    });
    onOpenChange(false);
  };

  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={onOpenChange} isDismissable>
      <Modal.Container size="sm">
        <Modal.Dialog className="rounded-[var(--radius-lg)] border border-[var(--color-rule)] bg-[var(--color-surface)] p-0">
          <form onSubmit={handleSubmit} noValidate>
            <Modal.Header className="border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-5 py-3.5">
              <Modal.Heading className="text-base font-semibold text-[var(--color-ink)]">
                Add school website
              </Modal.Heading>
            </Modal.Header>
            <Modal.Body className="flex flex-col gap-4 px-5 py-4">
              {error && (
                <div
                  role="alert"
                  className="rounded-[var(--radius-md)] border border-[var(--color-danger)] bg-[var(--color-danger-soft)] px-3 py-2 text-xs text-[var(--color-danger)]"
                >
                  {error}
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="link-label"
                  className="text-xs font-medium text-[var(--color-ink-2)]"
                >
                  Website name
                </label>
                <input
                  id="link-label"
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Gradescope"
                  className="gh-input"
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="link-url"
                  className="text-xs font-medium text-[var(--color-ink-2)]"
                >
                  URL
                </label>
                <input
                  id="link-url"
                  type="text"
                  inputMode="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://example.edu/gradescope"
                  className="gh-input font-mono-tabular"
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="link-category"
                  className="text-xs font-medium text-[var(--color-ink-2)]"
                >
                  Category
                </label>
                <select
                  id="link-category"
                  value={category}
                  onChange={(e) =>
                    setCategory(e.target.value as SchoolLinkCategory)
                  }
                  className="gh-select"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </Modal.Body>
            <Modal.Footer className="flex items-center justify-end gap-2 border-t border-[var(--color-rule)] bg-[var(--color-paper-2)] px-5 py-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onPress={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm">
                Add link
              </Button>
            </Modal.Footer>
          </form>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
