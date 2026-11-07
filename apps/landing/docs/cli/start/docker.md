---
title: Run in Docker
description: Run Hearthscale Server on a home server or a NAS, and use the models from every computer with Hearthscale.
---

Run Hearthscale Server on a home server or a NAS, and every computer with Hearthscale can use the models it runs. The home server doesn't need a screen. You set it up once in a browser, then manage it from Hearthscale on any of your computers.

The container runs the Server, which downloads models and runs them on the graphics card if there is one. Hearthscale on your computers connects to the Server over an encrypted connection and lists the Server's models next to your own. When you want to change something, you open the Server window right in Hearthscale. Your Hearthscale account decides which computers can use the Server. Without an account, you allow each computer yourself.

The image runs the same `hearthd` as the [one-line install](/docs/cli/start/install) and works on 64-bit x86 (x64) computers. Models and settings are kept in a single volume.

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

`hostname` is the name your computers show for the Server. On the first start, the Server downloads the runtime builds your hardware can run.

If you don't use Compose, run this instead:

```sh
docker run -d --name hearthscale --hostname homelab --restart unless-stopped -p 7285:7285 -v hearthscale:/data hearthscale/server
```

The image is also available as `ghcr.io/t-r3x3r/hearthscale-server`.

## Use a graphics card {#gpu}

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

For `docker run`, add `--gpus all`. Language models then run on the graphics card with CUDA.
:::
:::tab{title="AMD and Intel"}
Give the container the graphics devices and the group that can use them. To find the group's number, run `getent group render | cut -d: -f3` on the host.

```yaml
devices:
  - /dev/dri
group_add:
  - '989'
```

Replace `989` with that number. The Server then runs models with Vulkan.
:::
::::

Without a graphics card, models run on the processor.

## Open the setup page {#setup}

In a browser on any computer on the same network, go to `http://<server>:7285`. Replace `<server>` with the address of the computer running Docker, such as `192.168.1.20`, or a local name like `nas.local`.

:::figure{caption="The setup page of a Server named homelab."}
![The setup page: the Hearthscale mark, Set up homelab, the Link to your account button, and the Server's endpoint id below it.](/docs/images/server-setup-light.jpg)
:::

You can set up the Server with your Hearthscale account or without one. After setup, the page shows the Server's status and, while the Server holds no model, offers the models Hearthscale recommends for that computer. Until then, anyone on your network who opens the page can set up the Server, so do it right after you start the container.

## Set up with your account {#account}

::::steps
:::step

### Link the Server

On the setup page, choose **Link to your account**. In the tab that opens, sign in and choose **Link computer**. The setup page then shows that the Server is set up.
:::
:::step

### Sign in on your computers

On every computer that should use the Server, sign in to Hearthscale with the same account: click the **System** button near the bottom of the rail, choose **Account**, then choose **Sign in**. See [Link your computers](/docs/app/start/account).
:::
::::

Every computer signed in to your account can now use and manage the Server. There's nothing else to approve.

## Set up without an account {#keys}

::::steps
:::step

### Add the Server in Hearthscale

In Hearthscale, go to **Settings → Providers → Add a computer**. Enter the endpoint id shown on the setup page, give the Server a name, and choose **Add by endpoint id**.
:::
:::step

### Allow your computer

Your computer now appears on the setup page. Choose **Allow** next to it. Within a minute, the Server shows **Ready** in **Settings → Providers**. To check right away, choose **Check again**.
:::
::::

This computer can now use and manage the Server. To add another computer, add the Server there the same way, then allow that computer on the **API & access** page of the Server window. To let it manage the Server too, turn on **Can manage** under it. See [See and revoke access](/docs/server/sharing/access).

## Open the Server in Hearthscale {#open}

Click the **System** button near the bottom of the rail. Your home server appears by name, with the first letter of the name on the Server icon. Click it to open the Server window. It works just like the Server window on a computer with a screen.

:::figure{caption="The system menu with this computer's Server and a Server named homelab."}
![The lower part of the rail with the buttons unfolded above the system button: Server, homelab with an H on its icon and its tip, Help and docs, Account and Settings, and Marketplace below.](/docs/images/server-remote-rung-light.jpg)
:::

The Server also appears in **Settings → Providers → Other computers**, with the models it has.

## Download a model {#models}

In the Server window, open **Explore**, find a model, and choose **Download**. The model downloads to your home server, not to your computer, and appears in **My models** when it's ready. See [Run your first model](/docs/server/start/first-model).

:::figure{caption="The Server window of homelab, with two models."}
![The Server window of homelab on My models, with two models, the models folder below them, and Restart server at the bottom left.](/docs/images/server-remote-light.jpg)
:::

## Use a model in a conversation {#use}

Open the model picker in a conversation. Models on your home server show **On** and the Server's name, like **On homelab**. Choose one, and your messages go to the home server and the replies come back from it. Apps on your computers can use these models too. See [Choose a model](/docs/app/extend/models#computers).

## Manage the Server {#manage}

In the Server window, you can do everything you can do on the Server's own computer, except things only that computer can do, like stopping the Server. To restart it, choose **Restart server** at the bottom left. See [Manage from another computer](/docs/server/sharing/manage).

To use `hearthd` directly, run it inside the container:

```sh
docker exec -it hearthscale hearthd             # the dashboard
docker exec hearthscale hearthd status
```

Hearthscale on your account can always manage the Server, and the Server always keeps one computer that can manage it. See [A Server in Docker](/docs/server/sharing/manage#docker).

If you lose the only computer that manages the Server, let another computer manage it from inside the container. If that computer can't use the Server yet, add the Server there first.

```sh
docker exec -it hearthscale hearthd access allow --manage    # a computer that asks
docker exec -it hearthscale hearthd access manage            # a computer you allowed
docker exec -it hearthscale hearthd access revoke            # then remove the lost one
```

## Update the Server {#update}

When a new version is available, **Update** appears at the bottom left of the Server window. To update, pull the new image and start the container again.

::::tabs
:::tab{title="Compose"}
In the folder with `compose.yaml`, run:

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

- **Memory:** if you set a memory limit on the container, such as `mem_limit: 16g`, the Server stays within it.
- **Network:** your computers reach the Server over encrypted connections, so you don't need to open any ports. Port 7285 is only for the setup page.
- **Finding the Server on your network:** **Add a computer** lists the Server automatically only when the container uses the host's network, with `network_mode: host`. Otherwise, use your account or the endpoint id.
- **Data:** everything the Server keeps, including the endpoint id, is in the volume. Back up the volume to keep it.
