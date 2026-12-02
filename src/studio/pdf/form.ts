import {
  PDFCheckBox,
  PDFDocument,
  PDFDropdown,
  PDFOptionList,
  PDFRadioGroup,
  PDFTextField,
  StandardFonts,
  rgb
} from 'pdf-lib';

export type FormFieldType = 'text' | 'checkbox' | 'radio' | 'dropdown' | 'optionlist' | 'unknown';

export interface FormFieldDescriptor {
  name: string;
  type: FormFieldType;
  value: string | boolean | string[];
  options?: string[];
  isReadOnly: boolean;
}

export interface FormAnnotation {
  id: string;
  pageNumber: number;
  kind: 'text' | 'check';
  text: string;
  xRatio: number;
  yRatio: number;
  fontSize: number;
}

export async function inspectFormFields(bytes: Uint8Array): Promise<FormFieldDescriptor[]> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const form = doc.getForm();
  const fields = form.getFields();

  return fields.map((field) => {
    const name = field.getName();
    const isReadOnly = field.isReadOnly();

    if (field instanceof PDFTextField) {
      return {
        name,
        type: 'text',
        value: field.getText() ?? '',
        isReadOnly
      };
    }
    if (field instanceof PDFCheckBox) {
      return {
        name,
        type: 'checkbox',
        value: field.isChecked(),
        isReadOnly
      };
    }
    if (field instanceof PDFRadioGroup) {
      return {
        name,
        type: 'radio',
        value: field.getSelected() ?? '',
        options: field.getOptions(),
        isReadOnly
      };
    }
    if (field instanceof PDFDropdown) {
      return {
        name,
        type: 'dropdown',
        value: field.getSelected()[0] ?? '',
        options: field.getOptions(),
        isReadOnly
      };
    }
    if (field instanceof PDFOptionList) {
      return {
        name,
        type: 'optionlist',
        value: field.getSelected(),
        options: field.getOptions(),
        isReadOnly
      };
    }
    return {
      name,
      type: 'unknown',
      value: '',
      isReadOnly
    };
  });
}

export async function applyFormAndAnnotations(
  bytes: Uint8Array,
  values: Record<string, string | boolean | string[]>,
  annotations: FormAnnotation[],
  flatten: boolean
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const form = doc.getForm();

  for (const field of form.getFields()) {
    const name = field.getName();
    if (!(name in values)) continue;
    const val = values[name];

    if (field instanceof PDFTextField && typeof val === 'string') {
      field.setText(val);
    } else if (field instanceof PDFCheckBox && typeof val === 'boolean') {
      if (val) field.check();
      else field.uncheck();
    } else if (field instanceof PDFRadioGroup && typeof val === 'string') {
      if (val) field.select(val);
    } else if (field instanceof PDFDropdown && typeof val === 'string') {
      if (val) field.select(val);
    } else if (field instanceof PDFOptionList && Array.isArray(val)) {
      field.select(val);
    }
  }

  if (annotations.length > 0) {
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const pages = doc.getPages();
    for (const ann of annotations) {
      const page = pages[ann.pageNumber - 1];
      if (!page) continue;
      const { width, height } = page.getSize();
      const x = ann.xRatio * width;
      // PDF y-axis is bottom-up
      const y = height - ann.yRatio * height - ann.fontSize * 0.8;
      const content = ann.kind === 'check' ? '✓' : ann.text;
      page.drawText(content, {
        x,
        y,
        size: ann.fontSize,
        font,
        color: rgb(0.08, 0.15, 0.45)
      });
    }
  }

  if (flatten && form.getFields().length > 0) {
    form.flatten();
  }

  return doc.save();
}
