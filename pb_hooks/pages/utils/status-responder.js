module.exports = () => ({
    name: 'status-responder',
    onResponse: ({ content, api }) => {
        const status = api.status || api.data?.status || 200;
        api.response.html(status, content);
        return true;
    },
});
