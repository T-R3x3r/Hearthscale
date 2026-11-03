---
title: Run in Docker
description: Run Hearthscale Server in a container on a home server or a NAS, and use its models from every computer with Hearthscale.
---

Run Hearthscale Server on a home server or a NAS, and every computer with Hearthscale can use its models. The home server needs no screen. You set it up once from a browser, then manage it from Hearthscale on any of your computers.

The container runs the Server. It downloads the models and runs them, on the graphics card if there is one. Hearthscale on your computers connects to it over an encrypted connection, lists its models beside your own, and opens its window when you want to change something. Your Hearthscale account decides which computers may use it. Without an account, you allow each computer yourself.

The image runs the same `hearthd` as the [one-line install](/docs/cli/start/install), on 64-bit x86 (x64) computers. It keeps its models and settings in one volume.

## Start the container

Save this as `compose.yaml`, then run `docker compose up -d` in the same folder.

```yaml
services:
  hearthscale:
    image: hearthscale/server
    container_name: hearthscale
    hostname: homelab
    restart: unless-stopped
    ports:
      - '7285:7285'
    volumes:
      - hearthscale:/data

volumes:
  hearthscale:
```

`hostname` is the name your computers show for this Server. The first start downloads the runtime builds the computer can run.

Without Compose, this command does the same:

```sh
docker run -d --name hearthscale --hostname homelab --restart unless-stopped -p 7285:7285 -v hearthscale:/data hearthscale/server
```

The image is also published as `ghcr.io/t-r3x3r/hearthscale-server`.

## Use the graphics card {#gpu}

::::tabs
:::tab{title="NVIDIA"}
Install the [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html) on the host, then add this to the service:

```yaml
deploy:
  resources:
    reservations:
      devices:
        - driver: nvidia
          count: all
          capabilities: [gpu]
```

With `docker run`, add `--gpus all`. Language models then run with CUDA.
:::
:::tab{title="AMD and Intel"}
Give the container the graphics devices and the group that may use them. On the host, `getent group render | cut -d: -f3` prints that group's number.

```yaml
devices:
  - /dev/dri
group_add:
  - '989'
```

Use the number `getent` printed. The Server then runs its models with Vulkan.
:::
::::

Without a graphics card, the Server runs every model on the processor.

## Open the setup page {#setup}

Open `http://<server>:7285` in a browser on any computer on the same network. `<server>` is the address of the computer that runs Docker, such as `192.168.1.20`, or its local name, such as `nas.local`.

:::figure{caption="The setup page of a Server named homelab."}
![The setup page: the Hearthscale mark, Set up homelab, the Link to your account button, and the Server's endpoint id below it.](/docs/images/server-setup-light.jpg)
:::

Set the Server up with your account, or without one. Once it is set up, the page only shows its state. Until then, anyone on your network who opens the page can set it up, so set it up right after you start it.

## Set it up with your account {#account}

::::steps
:::step

### Link it to your account

On the setup page, choose **Link to your account**. In the tab that opens, sign in and choose **Link computer**. The setup page then says the Server is set up.
:::
:::step

### Sign in on your computers

On each computer that should use the Server, sign in to Hearthscale with the same account: click the system button near the bottom of the rail, choose **Account**, then **Sign in**. See [Link your computers](/docs/app/start/account).
:::
::::

Every computer on your account can now use and manage the Server. You don't approve them one by one.

## Or set it up without an account {#keys}

::::steps
:::step

### Add the Server in Hearthscale

In Hearthscale, open **Settings → Providers → Add a computer**, enter the endpoint id the setup page shows, give the Server a name, and choose **Add by endpoint id**.
:::
:::step

### Allow your computer

Your computer now shows on the setup page. Choose **Allow** beside it. Within a few seconds, the Server's row in **Settings → Providers** says **Ready**.
:::
::::

This computer can now use and manage the Server. To let another computer use it, add the Server there the same way, then choose **Allow** for it on the **API & access** page of the Server's window. See [See and revoke access](/docs/server/sharing/access).

## Open it in Hearthscale {#open}

Click the system button near the bottom of the rail. The Server is listed by its name, with a globe on its icon. Click it to open its window, which works like the Server window on a computer with a screen.

:::figure{caption="The system menu with this computer's Server and a Server named homelab."}
![The lower part of the rail with the buttons unfolded above the system button: Server, homelab with a globe on its icon and its tip, Help and docs, Account and Settings, and Marketplace below.](/docs/images/server-remote-rung-light.jpg)
:::

The Server also shows in **Settings → Providers → Other computers**, with its models listed below it.

## Get a model {#models}

In the Server's window, open **Explore**, find a model and choose **Download**. The model downloads to the home server, not to your computer, and shows in **My models** when it is done. See [Run your first model](/docs/server/start/first-model).

:::figure{caption="The window of homelab, with two models."}
![The Server window of homelab on My models, with two models, the models folder below them, and Restart server at the bottom left.](/docs/images/server-remote-light.jpg)
:::

## Use its models {#use}

In a conversation's model picker, the Server's models show **On** and its name, such as **On homelab**. Choose one. Your prompt goes to the home server, and the reply comes back from it. Apps on your computers use its models the same way. See [Choose a model](/docs/app/extend/models#computers).

## Manage it {#manage}

The Server's window does everything the Server window on its own computer does, except what only that computer can do, such as stopping the Server. **Restart server** at the bottom left starts it again. See [Manage from another computer](/docs/server/sharing/manage).

To use `hearthd` itself, run it inside the container:

```sh
docker exec -it hearthscale hearthd             # the dashboard
docker exec hearthscale hearthd status
```

## Update it {#update}

When a newer version is out, the Server's window shows **Update** at the bottom left. Pull the newer image and start the container again.

::::tabs
:::tab{title="Compose"}
In the folder with `compose.yaml`:

```sh
docker compose pull
docker compose up -d
```

:::
:::tab{title="docker run"}
Remove the container, then run the same command as before:

```sh
docker pull hearthscale/server
docker stop hearthscale
docker rm hearthscale
docker run -d --name hearthscale --hostname homelab --restart unless-stopped -p 7285:7285 -v hearthscale:/data hearthscale/server
```

:::
::::

Your models and settings stay in the volume.

## Good to know

- **Memory:** a memory limit on the container, such as `mem_limit: 16g`, is the most the Server plans to use.
- **Network:** your computers reach the Server over encrypted connections that need no open port. Port 7285 is only for the setup page.
- **Finding it on your network:** Hearthscale lists the Server under **Add a computer** only when the container uses the host's network, with `network_mode: host`. Otherwise, use your account or the endpoint id.
- **Data:** everything the Server keeps is in the volume, its endpoint id included. Back it up to keep them.
