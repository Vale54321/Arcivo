<script lang="ts">
	import { Switch } from '../../../../../../src';

	let notifications = $state(true);
	let registration = $state(false);
</script>

<div class="grid gap-5">
	<Switch label="Notifications" bind:checked={notifications} />
	<Switch
		label="Automatic registration"
		description="Creates an account when somebody logs in for the first time."
		bind:checked={registration}
	/>
	<Switch label="Managed by the server" description="Cannot be changed here." checked disabled />
	<Switch label="Password login" error="Turn on another way to log in first." />
</div>
