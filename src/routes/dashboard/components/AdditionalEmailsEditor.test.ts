import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdditionalEmailsEditor from './AdditionalEmailsEditor.svelte';
import { addAdditionalEmail, removeAdditionalEmail } from '../store.ts';

vi.mock('../store.ts', () => ({ addAdditionalEmail: vi.fn(), removeAdditionalEmail: vi.fn() }));

describe('AdditionalEmailsEditor', () => {
  beforeEach(() => {
    vi.mocked(addAdditionalEmail).mockReset();
    vi.mocked(removeAdditionalEmail).mockReset();
  });

  it('adds a spouse to the project', async () => {
    vi.mocked(addAdditionalEmail).mockResolvedValue(['mary@example.com']);
    render(AdditionalEmailsEditor, { props: { clientId: 'c1', emails: [] } });

    await fireEvent.click(screen.getByRole('button', { name: '+ Add another email' }));
    const input = screen.getByLabelText(/Another email for this project/);
    expect(screen.getByRole('button', { name: 'Add email' })).toBeDisabled();

    await fireEvent.input(input, { target: { value: ' mary@example.com ' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Add email' }));

    await waitFor(() => expect(addAdditionalEmail).toHaveBeenCalledWith('c1', 'mary@example.com'));
    await waitFor(() => expect(screen.getByRole('button', { name: '+ Add another email' })).toBeInTheDocument());
  });

  it('says why an email was refused and keeps the form open', async () => {
    vi.mocked(addAdditionalEmail).mockRejectedValue(new Error("That is already the client's main email."));
    render(AdditionalEmailsEditor, { props: { clientId: 'c1', emails: [] } });

    await fireEvent.click(screen.getByRole('button', { name: '+ Add another email' }));
    await fireEvent.input(screen.getByLabelText(/Another email for this project/), { target: { value: 'john@example.com' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Add email' }));

    expect(await screen.findByRole('alert')).toHaveTextContent("That is already the client's main email.");
    expect(screen.getByLabelText(/Another email for this project/)).toBeInTheDocument();
  });

  it('removes an email after confirming', async () => {
    vi.mocked(removeAdditionalEmail).mockResolvedValue([]);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(AdditionalEmailsEditor, { props: { clientId: 'c1', emails: ['mary@example.com'] } });

    expect(screen.getByText('mary@example.com')).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: 'Remove mary@example.com' }));

    await waitFor(() => expect(removeAdditionalEmail).toHaveBeenCalledWith('c1', 'mary@example.com'));
  });
});
