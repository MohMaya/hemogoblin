import type { GoogleSetup } from '../lib/googleSetup';
import { TextField } from './ui/TextField';

export function GoogleOAuthFields({ setup, onChange, quotaProject }: {
  readonly setup: GoogleSetup;
  readonly onChange: (next: GoogleSetup) => void;
  readonly quotaProject: boolean;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="type-meta font-semibold text-ink">Google Desktop app credentials</legend>
      <label className="block type-meta font-medium text-ink-secondary">
        OAuth client ID
        <TextField
          size="md" mono required autoComplete="off"
          placeholder="123-example.apps.googleusercontent.com"
          pattern="[A-Za-z0-9_\-]+\.apps\.googleusercontent\.com"
          value={setup.clientId}
          onChange={(event) => onChange({ ...setup, clientId: event.target.value.trim() })}
        />
      </label>
      <label className="block type-meta font-medium text-ink-secondary">
        Environment variable for the client secret
        <TextField
          size="md" mono required autoComplete="off"
          pattern="[A-Za-z_][A-Za-z0-9_]*"
          aria-describedby="google-env-help"
          value={setup.secretEnv}
          onChange={(event) => onChange({ ...setup, secretEnv: event.target.value.trim() })}
        />
      </label>
      <p id="google-env-help" className="type-caption text-ink-muted">
        Enter only the variable name. Set its value in the environment that starts Hemogoblin, then restart the app.
      </p>
      {quotaProject && (
        <label className="block type-meta font-medium text-ink-secondary">
          Quota project ID
          <TextField
            size="md" mono required placeholder="my-cloud-project"
            pattern="[a-z][a-z0-9\-]{4,28}[a-z0-9]"
            value={setup.project}
            onChange={(event) => onChange({ ...setup, project: event.target.value.trim() })}
          />
        </label>
      )}
    </fieldset>
  );
}
